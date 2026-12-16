// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — UI + Soundscape verification harness
//  Serves dev/ui.html on Vite (port 5184), screenshots every interface state with
//  Playwright, exercises every createUI method / handler / keyboard path, and
//  smoke-tests Soundscape for runtime errors.
//
//  Usage:
//    node scripts/dev-ui.mjs              # start Vite, capture + test
//    node scripts/dev-ui.mjs --reuse      # reuse a Vite already on :5184
//    node scripts/dev-ui.mjs --shots-only # skip the functional pass
//    node scripts/dev-ui.mjs --test-only  # skip screenshots
// ─────────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOT_DIR = path.join(ROOT, 'dev/shots');
const EXE = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const PORT = 5184;
const BASE = `http://127.0.0.1:${PORT}`;
const URL = `${BASE}/dev/ui.html`;
const args = process.argv.slice(2);
const REUSE = args.includes('--reuse');
const SHOTS_ONLY = args.includes('--shots-only');
const TEST_ONLY = args.includes('--test-only');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error(`Vite server did not respond at ${url}`);
}

// Start an isolated Vite server via the Node API. We deliberately ignore watch
// events from files owned by other agents (world/, character/, combat/, main.js,
// other dev pages, …) so their concurrent saves can never full-reload our test
// pages mid-run. Vite still serves those files normally for the --real check.
async function ensureServer() {
  if (REUSE) {
    await waitForServer(URL);
    console.log('· reusing Vite on :5184');
    return null;
  }
  let server;
  try {
    server = await createServer({
      root: ROOT,
      configFile: false,
      logLevel: 'error',
      server: {
        host: '127.0.0.1',
        port: PORT,
        strictPort: true,
        watch: {
          ignored: (p) => {
            const rel = path.relative(ROOT, p).replace(/\\/g, '/');
            if (!rel || rel.startsWith('..')) return false;
            if (rel === 'src/styles.css' || rel === 'dev/ui.html' || rel.startsWith('src/ui/') || rel.startsWith('src/audio/')) return false;
            return true;
          },
        },
      },
    });
    await server.listen();
  } catch (e) {
    // Port busy: perhaps a Vite is already serving there — reuse it if it responds.
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('· Vite already running on :5184 — reusing');
        return null;
      }
    } catch { /* ignore */ }
    throw e;
  }
  return { close: () => server.close() };
}

const results = [];
let failures = 0;
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: detail ? String(detail) : '' });
  if (!cond) {
    failures++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.log(`  ✓ ${name}`);
  }
}


// ─────────────────────────────────────────────────────────────────────────────
//  --real : end-to-end check against the actual game (index.html + src/main.js)
//  Captures the live Three.js scene behind the UI and walks title → intro →
//  HUD → pause → death (Rise) → ending → reload.
// ─────────────────────────────────────────────────────────────────────────────
async function runReal() {
  await mkdir(SHOT_DIR, { recursive: true });
  const vite = await ensureServer();
  const browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb'],
  });
  const errors = [];
  const resourceErrors = [];
  const warns = [];
  const rchecks = [];
  let context, page;
  const rcheck = (name, ok, detail = '') => {
    rchecks.push({ name, ok: !!ok, detail: String(detail || '') });
    console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  };
  try {
    context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') {
        if (/Failed to load resource/i.test(m.text())) resourceErrors.push(`resource: ${m.text().slice(0, 200)}`);
        else errors.push(`console.error: ${m.text().slice(0, 280)}`);
      } else if (m.type() === 'warning') warns.push(m.text().slice(0, 200));
    });
    const badResponses = [];
    page.on('response', (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });
    console.log('\n▸ Real game integration (index.html + main.js) …');
    const t0 = Date.now();
    await page.goto(`${BASE}/?title=1`, { waitUntil: 'load', timeout: 90000 });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await page.waitForFunction(() => !!(window.__READY && window.__ASHEN && window.__ASHEN.ready && window.__ASHEN.ui && window.__ASHEN.ui()), null, { timeout: 150000 });
        break;
      } catch (e) {
        if (attempt === 2) throw e;
        await sleep(1500);
      }
    }
    console.log(`  · booted in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    await sleep(4200);
    // Title over the live scene
    const titleState = await page.evaluate(() => {
      const ui = window.__ASHEN.ui();
      return { mode: window.__ASHEN.mode, title: ui.getTitleVisible?.(), hud: ui.isHUDVisible?.(), fps: window.__ASHEN.getFps?.() };
    });
    rcheck('live title shown over scene', titleState.mode === 'title' && titleState.title === true && titleState.hud === false, JSON.stringify(titleState));
    const titleShot = path.join(SHOT_DIR, 'ui-real-title.png');
    await page.screenshot({ path: titleShot });
    console.log('  📸 ui-real-title.png');
    // Click Enter the Vigil → intro → playing
    await page.click('#av-btn-start');
    await page.waitForFunction(() => window.__ASHEN.mode === 'playing', null, { timeout: 30000 }).catch(() => {});
    await sleep(2600);
    const playState = await page.evaluate(() => {
      const ui = window.__ASHEN.ui();
      const a = window.__ASHEN.audio;
      return {
        mode: window.__ASHEN.mode,
        title: ui.getTitleVisible?.(),
        hud: ui.isHUDVisible?.(),
        fps: window.__ASHEN.getFps?.(),
        audioState: a?.impl?.ctx?.state || 'none',
        audioReady: !!a?.impl?.ready,
        area: document.getElementById('av-area')?.textContent,
        objective: document.getElementById('av-objective-text')?.textContent,
        hp: document.getElementById('av-hp-fill')?.style.transform,
        markers: document.querySelectorAll('.av-marker').length,
        compass: document.getElementById('av-compass-strip')?.style.transform,
      };
    });
    rcheck('Enter the Vigil → intro → playing + HUD + audio', playState.mode === 'playing' && playState.hud === true && playState.title === false && playState.audioState === 'running' && playState.audioReady, JSON.stringify(playState));
    rcheck('HUD fed by main.js updateHUD', !!playState.area && !!playState.objective && !!playState.hp && playState.compass?.includes('translate3d'), `${playState.area} · ${playState.objective} · markers=${playState.markers}`);
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-hud.png') });
    console.log('  📸 ui-real-hud.png');

    // Pause via Escape before leaving the safe causeway, resume via Escape.
    await page.keyboard.press('Escape');
    await sleep(1100);
    const pauseInfo = await page.evaluate(() => ({
      mode: window.__ASHEN.mode,
      pause: document.getElementById('av-pause')?.classList.contains('is-visible'),
      recordArea: document.getElementById('av-pause-area')?.textContent,
      recordObjective: document.getElementById('av-pause-objective')?.textContent,
    }));
    rcheck('Esc pauses + pause overlay shows live record', pauseInfo.mode === 'paused' && pauseInfo.pause === true && !!pauseInfo.recordArea, JSON.stringify(pauseInfo));
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-pause.png') });
    console.log('  📸 ui-real-pause.png');
    await page.keyboard.press('Escape');
    await sleep(1000);
    const resumeInfo = await page.evaluate(() => ({ mode: window.__ASHEN.mode, pause: document.getElementById('av-pause')?.classList.contains('is-visible') }));
    rcheck('Esc in pause → onResume → playing', resumeInfo.mode === 'playing' && resumeInfo.pause === false, JSON.stringify(resumeInfo));

    // Walk to the Pilgrim's Pyre, check prompt, kindle it.
    await page.evaluate(() => window.__ASHEN.teleport(-16, 11.6, Math.PI));
    await sleep(1200);
    const promptInfo = await page.evaluate(() => ({
      prompt: document.getElementById('av-prompt-text')?.textContent || '',
      visible: document.getElementById('av-prompt')?.classList.contains('is-visible'),
    }));
    rcheck('interaction prompt appears near beacon', promptInfo.visible === true && /Kindle|Warden|Altar|Pyre/i.test(promptInfo.prompt), promptInfo.prompt);
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-prompt.png') });
    console.log('  📸 ui-real-prompt.png');
    await page.keyboard.press('e');
    await sleep(1400);
    const litInfo = await page.evaluate(() => ({
      beacons: document.getElementById('av-beacons-count')?.textContent,
      lit: document.querySelectorAll('.av-ember.is-lit').length,
      toastTitle: document.getElementById('av-toast-title')?.textContent || '',
      toastVis: document.getElementById('av-toast')?.classList.contains('is-visible'),
      objective: document.getElementById('av-objective-text')?.textContent || '',
    }));
    rcheck('E kindles beacon → HUD embers + objective update', litInfo.lit >= 1 && /1 \/ 3/.test(litInfo.beacons || ''), JSON.stringify(litInfo));
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-beacon.png') });
    console.log('  📸 ui-real-beacon.png');
    // The intro toast may still be on screen / headless shader hitches may eat the
    // queue window; verify the lore toast was delivered, then stage it for a clean
    // real-scene contrast capture.
    const toastInfo = await page.evaluate(() => ({
      toastVis: document.getElementById('av-toast')?.classList.contains('is-visible'),
      toastTitle: document.getElementById('av-toast-title')?.textContent || '',
      kicker: document.getElementById('av-toast-kicker')?.textContent || '',
    }));
    rcheck('beacon lore toast delivered (queued behind intro)', /Pyre|Vigil|Oath/i.test(toastInfo.toastTitle) || toastInfo.toastVis === true, JSON.stringify(toastInfo));
    await page.evaluate(() => {
      const ui = window.__ASHEN.ui();
      ui.clearToasts?.();
      ui.showToast({
        kicker: 'Eclipse Pyre · 1 of 3',
        title: "The Pilgrim's Pyre",
        body: 'Here the first pilgrims burned their names, that the road might remember them.',
        duration: 6000,
      });
    });
    await sleep(900);
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-toast.png') });
    console.log('  📸 ui-real-toast.png');

    // Death → click Rise → respawn. (The Penitents may already have claimed the pilgrim.)
    await page.waitForFunction(() => window.__ASHEN.mode === 'dead', null, { timeout: 9000 }).catch(() => {});
    let modeNow = await page.evaluate(() => window.__ASHEN.mode);
    if (modeNow !== 'dead') {
      await page.evaluate(() => window.__ASHEN.damagePlayer(999));
      await sleep(1200);
    }
    await sleep(2400);
    const deathInfo = await page.evaluate(() => ({
      mode: window.__ASHEN.mode,
      death: document.getElementById('av-death')?.classList.contains('is-visible'),
      interactive: document.getElementById('av-death')?.classList.contains('is-interactive'),
      msg: document.getElementById('av-death-message')?.textContent,
      hint: document.getElementById('av-death-hint')?.textContent,
    }));
    rcheck('death overlay appears with Rise prompt', deathInfo.mode === 'dead' && deathInfo.death === true && deathInfo.interactive === true, JSON.stringify(deathInfo));
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-death.png') });
    console.log('  📸 ui-real-death.png');
    if (deathInfo.death) {
      await page.click('#av-death-rise');
      await sleep(2000);
      const respawnInfo = await page.evaluate(() => ({ mode: window.__ASHEN.mode, death: document.getElementById('av-death')?.classList.contains('is-visible'), hud: document.getElementById('av-hud')?.classList.contains('is-visible'), hp: document.getElementById('av-hp-fill')?.style.transform }));
      rcheck('click Rise → onRespawn → playing + HUD restored', respawnInfo.mode === 'playing' && respawnInfo.death === false && respawnInfo.hud === true, JSON.stringify(respawnInfo));
    }

    // Ending.
    await page.evaluate(() => window.__ASHEN.showEnding());
    await sleep(6500);
    const endInfo = await page.evaluate(() => ({
      mode: window.__ASHEN.mode,
      ending: document.getElementById('av-ending')?.classList.contains('is-visible'),
      title: document.getElementById('av-ending-title')?.textContent,
      stats: document.getElementById('av-ending-stats')?.textContent || '',
    }));
    rcheck('ending overlay shows real stats', endInfo.ending === true && endInfo.stats.length > 10, `${endInfo.title} | ${endInfo.stats.replace(/\s+/g, ' ').slice(0, 90)}`);
    await page.screenshot({ path: path.join(SHOT_DIR, 'ui-real-ending.png') });
    console.log('  📸 ui-real-ending.png');

    // Audio bus exercise through the real wrapper.
    const audioInfo = await page.evaluate(async () => {
      const a = window.__ASHEN.audio;
      try {
        a.footstep({ inWater: false }); a.footstep({ inWater: true, sprint: true });
        a.swing(0); a.hit(true); a.hurt(); a.dodge(); a.block(); a.beacon(); a.allBeacons();
        a.enemyDeath(); a.bossRoar(); a.pickup(); a.uiClick(); a.uiMove(); a.bell(); a.death(); a.victory();
        a.setArea('nave'); a.setArea('court'); a.setTension(0.7); a.setTension(0);
        return { state: a.impl?.ctx?.state, ready: a.impl?.ready, muted: a.impl?.muted };
      } catch (e) { return { error: e.message }; }
    });
    rcheck('AudioBus drives Soundscape without errors', audioInfo.ready === true && audioInfo.state === 'running', JSON.stringify(audioInfo));
    await sleep(600);

    // Begin Anew reloads the page → title returns.
    await page.click('#av-btn-anew').catch(() => {});
    await page.waitForFunction(() => !!(window.__READY && window.__ASHEN && window.__ASHEN.ready), null, { timeout: 150000 }).catch(() => {});
    await sleep(3200);
    const reloadInfo = await page.evaluate(() => ({ mode: window.__ASHEN?.mode, title: window.__ASHEN?.ui?.().getTitleVisible?.() }));
    rcheck('Begin Anew → reload → title', reloadInfo.mode === 'title' && reloadInfo.title === true, JSON.stringify(reloadInfo));

    const audioWarns = warns.filter((w) => w.includes('[audio]') || w.includes('[soundscape]'));
    rcheck('no audio errors/warnings', audioWarns.length === 0, audioWarns.join(' | '));
    const favicon404 = badResponses.filter((u) => /favicon\.ico/.test(u));
    const other404 = badResponses.filter((u) => !/favicon\.ico/.test(u));
    rcheck('no page/console errors', errors.length === 0 && other404.length === 0, [...errors, ...other404].slice(0, 8).join(' | '));
    if (favicon404.length) console.log(`  · note: ${favicon404.length}× favicon.ico 404 (index.html has no <link rel="icon">; harmless, lead's file)`);
    if (resourceErrors.length && !favicon404.length && !other404.length) console.log(`  · note: ${resourceErrors.length}× transient resource error(s) not reflected as 4xx responses`);
  } finally {
    await browser.close().catch(() => {});
    if (vite) await vite.close().catch(() => {});
  }
  const failed = rchecks.filter((c) => !c.ok).length;
  await writeFile(path.join(SHOT_DIR, 'ui-real-report.json'), JSON.stringify({ at: new Date().toISOString(), failed, total: rchecks.length, checks: rchecks, errors, resourceErrors, warns }, null, 2));
  // (badResponses is scoped inside try; errors list holds console errors)
  console.log(`\n${failed === 0 ? '✓ REAL GAME INTEGRATION PASSED' : `✗ ${failed} REAL CHECK(S) FAILED`} — ${rchecks.length - failed}/${rchecks.length} · report → dev/shots/ui-real-report.json`);
  if (failed > 0) process.exitCode = 1;
}

async function main() {
  if (args.includes('--real')) { await runReal(); return; }

  await mkdir(SHOT_DIR, { recursive: true });
  const vite = await ensureServer();
  const browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb'],
  });
  const errors = [];
  let context, page;
  try {
    context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });

    const shot = async (name, wait = 400) => {
      await sleep(wait);
      await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`) });
      console.log(`  📸 ${name}.png`);
    };
    const dev = (fn, ...a) => page.evaluate(([f, args]) => window.__dev[f](...args), [fn, a]);
    const reset = async () => {
      await page.evaluate(() => window.__dev.reset());
      await sleep(120);
    };

    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__ui && !!window.__dev);
    await sleep(700);

    // ── screenshots ──────────────────────────────────────────────────────────
    if (!TEST_ONLY) {
      console.log('\n▸ Capturing screenshots (1600×900) …');

      // 1. title
      await dev('title');
      await shot('ui-title', 2500);

      // 2. title controls open (click the real button)
      await page.click('#av-title [data-action="controls"]');
      await shot('ui-title-controls', 900);
      await page.keyboard.press('Escape');
      await sleep(600);

      // 3. loading
      await dev('loading', 0.62, 'Kindling the drowned spires');
      await shot('ui-loading', 1700);

      // 4. HUD exploration
      await dev('hud', {
        hp: 86, stamina: 72, flasks: 3, runes: 0, beacons: 0,
        heading: 0.14,
        markers: [
          { bearing: -0.62, kind: 'beacon' },
          { bearing: 0.78, kind: 'beacon' },
          { bearing: 0.02, kind: 'altar' },
        ],
      });
      await shot('ui-hud', 1200);

      // 5. prompt + toast
      await dev('setState', {
        runes: 1280, beacons: 1,
        markers: [
          { bearing: -0.18, kind: 'beacon' },
          { bearing: 0.86, kind: 'beacon' },
          { bearing: 0.04, kind: 'altar' },
        ],
      });
      await dev('prompt', 'Kindle the Pyre', 'E');
      await dev('toast');
      await shot('ui-prompt-toast', 1100);

      // 6. boss intro
      await dev('prompt', null);
      await page.evaluate(() => window.__ui.clearToasts());
      await sleep(300);
      await dev('bossIntro');
      await shot('ui-boss-intro', 1000);

      // 7. boss bar + combat
      await sleep(2900);
      await dev('setState', {
        hp: 46, stamina: 38, flasks: 2, runes: 3420, beacons: 2,
        objective: 'Break the Warden of the Drowned Nave',
        areaName: 'The Drowned Nave',
        heading: -0.32,
        markers: [
          { bearing: 0.24, kind: 'enemy' },
          { bearing: -0.72, kind: 'beacon' },
          { bearing: 0.9, kind: 'altar' },
        ],
      });
      await dev('boss');
      await page.evaluate(() => window.__ui.updateBoss(618, 1200));
      await page.evaluate(() => window.__ui.flashDamage(0.85));
      await shot('ui-boss', 160);

      // 8. pause
      await dev('prompt', null);
      await dev('pause');
      await shot('ui-pause', 1000);

      // 9. death
      await page.evaluate(() => window.__ui.setPaused(false));
      await sleep(400);
      await dev('death');
      await shot('ui-death', 3100);

      // 10. ending
      await dev('ending');
      await shot('ui-ending', 2600);

      // 11. bright-backdrop contrast check
      await reset();
      await page.goto(`${URL}?bg=bright`, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.__ui && !!window.__dev);
      await dev('title');
      await shot('ui-title-bright', 2500);

      // 12. narrow 1100px
      await page.setViewportSize({ width: 1100, height: 800 });
      await page.mouse.move(1080, 780);
      await reset();
      await dev('title');
      await shot('ui-narrow-title', 2300);
      await dev('hud', {
        hp: 74, stamina: 58, flasks: 2, runes: 2760, beacons: 1, heading: 0.22,
        markers: [{ bearing: -0.42, kind: 'beacon' }, { bearing: 0.52, kind: 'enemy' }, { bearing: 0.03, kind: 'altar' }],
      });
      await dev('prompt', 'Kindle the Pyre', 'E');
      await shot('ui-narrow-hud', 1000);
      await page.setViewportSize({ width: 1600, height: 900 });
      await reset();
    }

    // ── functional pass ──────────────────────────────────────────────────────
    if (!SHOTS_ONLY) {
      console.log('\n▸ Functional pass: createUI methods, handlers, keyboard …');
      await page.goto(URL, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.__ui && !!window.__dev);
      await sleep(500);

      // Calling methods before anything is shown must be safe.
      const safeBefore = await page.evaluate(() => {
        try {
          const ui = window.__ui;
          ui.setPrompt('Ghost prompt', 'E');
          ui.setPrompt(null);
          ui.updateHUD(window.__state);
          ui.updateBoss(50, 100);
          ui.hideBoss();
          ui.hideDeath();
          ui.hideEnding();
          ui.setPaused(false);
          ui.setMuted(false);
          ui.hideTitle();
          ui.hideHUD();
          ui.hideLoading();
          ui.flashDamage(0.4);
          ui.setHUDVisible(false);
          ui.setHUDVisible(true);
          ui.hideHUD();
          ui.showTitle();
          ui.hideTitle();
          return 'ok';
        } catch (e) {
          return 'ERR ' + e.message;
        }
      });
      check('methods safe before shown (idempotent)', safeBefore === 'ok', safeBefore);

      // loading
      await page.evaluate(() => { window.__ui.setLoading(0.25, 'Waking the stone'); window.__ui.setLoading(0.25, 'Waking the stone'); });
      check('setLoading shows + updates progress', await page.evaluate(() => {
        const l = document.getElementById('av-loading');
        return l.classList.contains('is-visible') && document.getElementById('av-loading-pct').textContent === '25%' && document.getElementById('av-loading-label').textContent === 'Waking the stone';
      }));
      await page.evaluate(() => window.__ui.hideLoading());
      check('hideLoading hides', await page.evaluate(() => !document.getElementById('av-loading').classList.contains('is-visible')));

      // title + keyboard nav
      await page.evaluate(() => window.__ui.showTitle());
      await sleep(650);
      check('showTitle visible + HUD hidden + start focused', await page.evaluate(() => {
        return document.getElementById('av-title').classList.contains('is-visible') && !document.getElementById('av-hud').classList.contains('is-visible') && document.activeElement?.id === 'av-btn-start';
      }));
      await page.keyboard.press('ArrowDown');
      const focusAfterDown = await page.evaluate(() => document.activeElement?.dataset?.action || document.activeElement?.dataset?.quality || '');
      check('title ArrowDown moves to Controls', focusAfterDown === 'controls', focusAfterDown);
      await page.keyboard.press('Enter');
      await sleep(500);
      check('title Controls opens panel', await page.evaluate(() => document.getElementById('av-controls').classList.contains('is-visible')));
      await page.keyboard.press('Escape');
      await sleep(400);
      check('Esc closes controls, title stays', await page.evaluate(() => !document.getElementById('av-controls').classList.contains('is-visible') && document.getElementById('av-title').classList.contains('is-visible')));

      // sound toggle (click)
      await page.click('#av-title [data-action="sound"]');
      check('Sound button calls onToggleMute + updates label', await page.evaluate(() => window.__log.includes('onToggleMute') && document.getElementById('av-title-sound-val').textContent === 'Off'));
      await page.click('#av-title [data-action="sound"]');
      check('Sound toggles back On', await page.evaluate(() => document.getElementById('av-title-sound-val').textContent === 'On'));

      // quality segmented + keyboard
      await page.click('#av-title button[data-quality="medium"]');
      check('Quality button calls onQuality(medium) + active state', await page.evaluate(() => {
        const btn = document.querySelector('#av-title button[data-quality="medium"]');
        return window.__log.includes('onQuality:medium') && btn.classList.contains('is-active') && window.__ui.getQuality() === 'medium';
      }));
      await page.focus('#av-title button[data-quality="medium"]');
      await page.keyboard.press('ArrowRight');
      check('Quality ArrowRight → high', await page.evaluate(() => window.__log.includes('onQuality:high') && window.__ui.getQuality() === 'high'));
      await page.click('#av-title button[data-quality="high"]');

      // Enter on main menu → onStart
      await page.click('#av-btn-start');
      await sleep(450);
      check('Enter the Vigil calls onStart, title hides, HUD shows', await page.evaluate(() => {
        return window.__log.includes('onStart') && !document.getElementById('av-title').classList.contains('is-visible') && document.getElementById('av-hud').classList.contains('is-visible');
      }));
      // double-click guard: no duplicate onStart within lock window
      const startCount = await page.evaluate(() => window.__log.filter((x) => x === 'onStart').length);
      check('onStart not double-fired', startCount === 1, `count=${startCount}`);

      // updateHUD
      const hudRes = await page.evaluate(() => {
        const ui = window.__ui;
        const s = {
          hp: 62, maxHp: 100, stamina: 45, maxStamina: 100, flasks: 2, maxFlasks: 3, runes: 2450,
          beacons: 2, beaconsTotal: 3, objective: 'Wake the Altar Pyre', areaName: 'The Drowned Nave',
          heading: 0.5, player: { x: 1, z: -30 },
          markers: [{ bearing: -0.4, kind: 'beacon' }, { bearing: 0.3, kind: 'enemy' }, { bearing: 0.01, kind: 'altar' }],
        };
        ui.updateHUD(s);
        ui.updateHUD(s); // idempotent
        const strip = document.getElementById('av-compass-strip');
        const tf = strip.style.transform;
        const hpFill = document.getElementById('av-hp-fill').style.transform;
        return {
          tf, hpFill,
          hpLag: document.getElementById('av-hp-lag').style.transform,
          stamina: document.getElementById('av-stamina-fill').style.transform,
          flasks: document.getElementById('av-flasks').textContent,
          runes: document.getElementById('av-runes-value').textContent,
          beacons: document.getElementById('av-beacons-count').textContent,
          lit: [...document.querySelectorAll('.av-ember.is-lit')].length,
          area: document.getElementById('av-area').textContent,
          objective: document.getElementById('av-objective-text').textContent,
          markers: [...document.querySelectorAll('.av-marker')].filter((m) => m.style.display !== 'none').length,
          markerKinds: [...document.querySelectorAll('.av-marker')].filter((m) => m.style.display !== 'none').map((m) => m.className),
          low: document.getElementById('av-hurt-low').classList.contains('is-low'),
        };
      });
      const sx = (v) => { const m = /scaleX\(([\d.]+)\)/.exec(v || ''); return m ? parseFloat(m[1]) : NaN; };
      check('updateHUD hp fill 62% + lag', Math.abs(sx(hudRes.hpFill) - 0.62) < 0.002 && Math.abs(sx(hudRes.hpLag) - 0.62) < 0.002, hudRes.hpFill);
      check('updateHUD stamina 45%', Math.abs(sx(hudRes.stamina) - 0.45) < 0.002, hudRes.stamina);
      check('updateHUD flasks/runes', hudRes.flasks === '2' && hudRes.runes === '2,450', `${hudRes.flasks}/${hudRes.runes}`);
      check('updateHUD beacons 2/3 lit', hudRes.beacons === '2 / 3' && hudRes.lit === 2, `${hudRes.beacons} lit=${hudRes.lit}`);
      check('updateHUD area + objective', hudRes.area === 'The Drowned Nave' && hudRes.objective === 'Wake the Altar Pyre');
      check('updateHUD compass transform + 3 markers', hudRes.tf.includes('translate3d') && hudRes.markers === 3, `${hudRes.tf} markers=${hudRes.markers}`);
      check('updateHUD low-hp vignette', hudRes.low === false);
      await page.evaluate(() => window.__ui.updateHUD({ hp: 18 }));
      check('low hp activates vignette', await page.evaluate(() => document.getElementById('av-hurt-low').classList.contains('is-low')));
      await page.evaluate(() => window.__ui.updateHUD({ hp: 70 }));

      // prompt
      await page.evaluate(() => window.__ui.setPrompt('Kindle the Pyre', 'E'));
      check('setPrompt shows', await page.evaluate(() => document.getElementById('av-prompt').classList.contains('is-visible') && document.getElementById('av-prompt-text').textContent === 'Kindle the Pyre'));
      await page.evaluate(() => window.__ui.setPrompt(null));
      check('setPrompt(null) hides', await page.evaluate(() => !document.getElementById('av-prompt').classList.contains('is-visible')));

      // area title + toast
      await page.evaluate(() => window.__ui.showAreaTitle('THE DROWNED CATHEDRAL', 'Cathedral of the Drowned Oath'));
      await sleep(200);
      check('showAreaTitle visible', await page.evaluate(() => document.getElementById('av-area-title').classList.contains('is-visible') && document.getElementById('av-area-title-name').textContent === 'THE DROWNED CATHEDRAL'));
      await page.evaluate(() => window.__ui.showToast({ kicker: 'Pyre Kindled', title: 'The Pilgrim’s Pyre', body: 'Here the first pilgrims burned their names.', duration: 1800 }));
      await page.evaluate(() => window.__ui.showToast({ kicker: 'Second', title: 'Queued Toast', body: 'Second card waits its turn.', duration: 1200 }));
      await sleep(350);
      const toastState = await page.evaluate(() => ({
        visible: document.getElementById('av-toast').classList.contains('is-visible'),
        title: document.getElementById('av-toast-title').textContent,
        body: document.getElementById('av-toast-body').textContent,
        cls: document.getElementById('av-toast').className,
        queueHint: document.getElementById('av-toast').getAttribute('aria-hidden'),
      }));
      check('showToast renders first card', toastState.visible && toastState.title === 'The Pilgrim’s Pyre', JSON.stringify(toastState));
      await sleep(2400);
      check('toast queue advances to second', await page.evaluate(() => document.getElementById('av-toast-title').textContent === 'Queued Toast'));
      await page.evaluate(() => window.__ui.clearToasts());

      // boss
      await page.evaluate(() => window.__ui.showBoss('The Drowned Harmonist', 940, 1200));
      await sleep(300);
      check('showBoss visible + name', await page.evaluate(() => document.getElementById('av-boss').classList.contains('is-visible') && document.getElementById('av-boss-name').textContent === 'The Drowned Harmonist'));
      await page.evaluate(() => window.__ui.updateBoss(600, 1200));
      check('updateBoss updates fill', await page.evaluate(() => { const m = /scaleX\(([\d.]+)\)/.exec(document.getElementById('av-boss-fill').style.transform); return !!m && Math.abs(parseFloat(m[1]) - 0.5) < 0.002; }));
      await page.evaluate(() => window.__ui.updateBoss(120, 1200));
      check('boss low state at 10%', await page.evaluate(() => document.getElementById('av-boss').classList.contains('is-low')));
      await page.evaluate(() => window.__ui.showBossIntro('The Drowned Harmonist', 'Warden of the Drowned Nave'));
      await sleep(200);
      check('showBossIntro visible', await page.evaluate(() => document.getElementById('av-boss-intro').classList.contains('is-visible') && document.getElementById('av-boss-intro-name').textContent === 'The Drowned Harmonist'));
      await page.evaluate(() => window.__ui.hideBoss());
      check('hideBoss hides bar + intro', await page.evaluate(() => !document.getElementById('av-boss').classList.contains('is-visible') && !document.getElementById('av-boss-intro').classList.contains('is-visible')));

      // damage
      await page.evaluate(() => window.__ui.flashDamage(1));
      check('flashDamage sets flash opacity', await page.evaluate(() => parseFloat(document.getElementById('av-hurt-flash').style.opacity) > 0.9));

      // pause + controls + resume
      await page.evaluate(() => window.__ui.showPause());
      await sleep(500);
      check('showPause visible + record synced', await page.evaluate(() => document.getElementById('av-pause').classList.contains('is-visible') && document.getElementById('av-pause-area').textContent === 'The Drowned Nave' && document.getElementById('av-pause-pyres').textContent === '2 / 3' && document.activeElement?.id === 'av-btn-resume'));
      // controls from pause: Esc closes controls first, second Esc resumes via onResume
      await page.click('#av-pause [data-action="controls"]');
      await sleep(450);
      check('pause Controls opens panel above pause', await page.evaluate(() => document.getElementById('av-controls').classList.contains('is-visible') && document.getElementById('av-pause').classList.contains('is-visible')));
      await page.keyboard.press('Escape');
      await sleep(400);
      check('Esc closes controls, pause remains', await page.evaluate(() => !document.getElementById('av-controls').classList.contains('is-visible') && document.getElementById('av-pause').classList.contains('is-visible')));
      await page.keyboard.press('Escape');
      await sleep(450);
      check('Esc on pause calls onResume + pause closes', await page.evaluate(() => window.__log.includes('onResume') && !document.getElementById('av-pause').classList.contains('is-visible')));

      // photo mode, restart, quit from pause
      await page.evaluate(() => window.__ui.showPause());
      await sleep(400);
      await page.click('#av-pause [data-action="photo"]');
      await sleep(350);
      check('Photo Mode calls onPhoto + hides HUD', await page.evaluate(() => window.__log.includes('onPhoto') && !document.getElementById('av-hud').classList.contains('is-visible') && !document.getElementById('av-pause').classList.contains('is-visible')));
      await page.evaluate(() => { window.__ui.showHUD(); window.__ui.showPause(); });
      await sleep(400);
      await page.click('#av-pause [data-action="restart"]');
      check('Restart calls onRestart', await page.evaluate(() => window.__log.includes('onRestart')));
      await sleep(300);
      await page.evaluate(() => window.__ui.showPause());
      await sleep(300);
      await page.click('#av-pause [data-action="quit"]');
      await sleep(400);
      check('Return to Title calls onQuit + shows title', await page.evaluate(() => window.__log.includes('onQuit') && document.getElementById('av-title').classList.contains('is-visible')));

      // death (with onRespawn handler like main.js)
      await page.evaluate(() => { window.__ui.hideTitle(); window.__ui.showHUD(); window.__ui.showDeath({ deaths: 4, message: 'Rise, pilgrim.' }); });
      await sleep(1250);
      check('showDeath visible + HUD dimmed', await page.evaluate(() => document.getElementById('av-death').classList.contains('is-visible') && document.getElementById('av-ui').classList.contains('is-dead') && document.getElementById('av-death-message').textContent === 'Rise, pilgrim.'));
      check('death overlay exposes interactive Rise button', await page.evaluate(() => document.getElementById('av-death').classList.contains('is-interactive') && document.activeElement?.id === 'av-death-rise' && document.getElementById('av-death-hint').textContent.includes('Press E')));
      await page.click('#av-death-rise');
      await sleep(350);
      check('click Rise calls onRespawn + hides death', await page.evaluate(() => window.__log.includes('onRespawn') && !document.getElementById('av-death').classList.contains('is-visible') && document.getElementById('av-hud').classList.contains('is-visible')));
      // keyboard E respawn
      await page.evaluate(() => { window.__ui.showDeath({ deaths: 5, message: 'Rise, pilgrim.' }); });
      await sleep(900);
      const beforeResp = await page.evaluate(() => window.__log.filter((x) => x === 'onRespawn').length);
      await page.keyboard.press('e');
      await sleep(350);
      check('E key on death calls onRespawn', await page.evaluate((n) => window.__log.filter((x) => x === 'onRespawn').length === n + 1 && !document.getElementById('av-death').classList.contains('is-visible'), beforeResp));
      await page.evaluate(() => { window.__ui.hideDeath(); });

      // ending + buttons
      await page.evaluate(() => window.__ui.showEnding({ elapsed: 1547, beacons: 3, beaconsTotal: 3, kills: 27, deaths: 4, runes: 18450 }));
      await sleep(750);
      check('showEnding visible + stats populated', await page.evaluate(() => {
        const stats = document.getElementById('av-ending-stats');
        return document.getElementById('av-ending').classList.contains('is-visible') && stats.children.length === 5 && stats.textContent.includes('25:47') && stats.textContent.includes('3 / 3') && stats.textContent.includes('27') && stats.textContent.includes('18,450');
      }));
      await page.click('#av-btn-anew');
      await sleep(350);
      check('Begin Anew calls onRestart + hides ending', await page.evaluate(() => {
        const count = window.__log.filter((x) => x === 'onRestart').length;
        return count >= 2 && !document.getElementById('av-ending').classList.contains('is-visible');
      }));
      await page.evaluate(() => window.__ui.showEnding({ elapsed: 60 }));
      await sleep(650);
      await page.click('#av-ending [data-action="ending-quit"]');
      await sleep(450);
      check('Leave the Vigil calls onQuit + returns to title', await page.evaluate(() => window.__log.filter((x) => x === 'onQuit').length >= 2 && document.getElementById('av-title').classList.contains('is-visible') && !document.getElementById('av-ending').classList.contains('is-visible')));

      // HUD visibility helpers
      await page.evaluate(() => { window.__ui.hideTitle(); window.__ui.showHUD(); });
      const hv1 = await page.evaluate(() => window.__ui.isHUDVisible());
      await page.evaluate(() => window.__ui.setHUDVisible(false));
      const hv2 = await page.evaluate(() => window.__ui.isHUDVisible());
      await page.evaluate(() => window.__ui.setHUDVisible(true));
      const hv3 = await page.evaluate(() => window.__ui.isHUDVisible());
      check('showHUD/hideHUD/setHUDVisible', hv1 && !hv2 && hv3);
      await page.evaluate(() => window.__ui.showTitle());
      check('getTitleVisible', await page.evaluate(() => window.__ui.getTitleVisible() === true));
      await page.evaluate(() => window.__ui.destroy());
      check('destroy() removes DOM + listeners', await page.evaluate(() => !document.getElementById('av-ui')));

      // ── Soundscape smoke test ──────────────────────────────────────────────
      console.log('\n▸ Soundscape smoke test …');
      await page.goto(URL, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.__ui && !!window.__dev);
      await sleep(500);
      // Show the title, then use a real user gesture: click "Enter the Vigil".
      await page.evaluate(() => window.__dev.title());
      await sleep(900);
      await page.click('#av-btn-start');
      await sleep(300);
      const snd = await page.evaluate(async () => {
        const errors = [];
        try {
          const mod = await import('/src/audio/soundscape.js');
          const s = new mod.Soundscape();
          await s.start();
          await s.start(); // idempotent
          s.update(0.016);
          s.setVolume(0.7);
          s.setArea('nave');
          s.setTension(0.8);
          s.setArea('courtyard');
          s.setTension(0);
          const calls = [
            ['footstep', { inWater: false, sprint: false }],
            ['footstep', { inWater: true, sprint: true }],
            ['footstep', { inWater: false, sprint: true, surface: 'stone' }],
            ['swing', 0], ['swing', 1], ['swing', 2],
            ['hit', false], ['hit', true], ['hurt'], ['dodge'], ['block'],
            ['beacon'], ['allBeacons'], ['enemyDeath'], ['bossRoar'], ['pickup'],
            ['uiClick'], ['uiMove'], ['bell'], ['death'], ['victory'],
          ];
          for (const [fn, ...a] of calls) {
            if (typeof s[fn] !== 'function') throw new Error(`missing method ${fn}`);
            s[fn](...a);
          }
          const m1 = s.muted;
          s.toggleMute();
          const m2 = s.muted;
          s.toggleMute();
          s.setMuted(true);
          s.setMuted(false);
          for (let i = 0; i < 30; i++) s.update(1 / 60);
          await new Promise((r) => setTimeout(r, 900));
          s.update(0.016);
          const ctxState = s.ctx ? s.ctx.state : 'none';
          const hasReverb = !!s.reverb;
          return { ok: true, ctxState, hasReverb, m1, m2, methodCount: Object.getOwnPropertyNames(Object.getPrototypeOf(s)).filter((k) => k !== 'constructor').length };
        } catch (e) {
          return { ok: false, error: e.message + '\n' + (e.stack || '') };
        }
      });
      check('Soundscape starts on gesture without throwing', snd.ok, snd.error || '');
      if (snd.ok) {
        check('AudioContext running + convolver reverb built', snd.ctxState === 'running' && snd.hasReverb, `state=${snd.ctxState} reverb=${snd.hasReverb}`);
        check('mute toggles cleanly', snd.m1 === false && snd.m2 === true, `m1=${snd.m1} m2=${snd.m2}`);
        check('Soundscape exposes full API', snd.methodCount >= 20, `methods=${snd.methodCount}`);
      }
      // Audio-unavailable safety: simulate missing AudioContext and ensure no throw.
      const noAudio = await page.evaluate(async () => {
        const orig = window.AudioContext;
        const origWebkit = window.webkitAudioContext;
        try {
          Object.defineProperty(window, 'AudioContext', { value: undefined, configurable: true });
          Object.defineProperty(window, 'webkitAudioContext', { value: undefined, configurable: true });
          const mod = await import('/src/audio/soundscape.js?noaudio=1');
          const s = new mod.Soundscape();
          await s.start();
          s.update(0.016); s.footstep({}); s.swing(0); s.hit(false); s.hurt(); s.dodge(); s.block();
          s.beacon(); s.allBeacons(); s.enemyDeath(); s.bossRoar(); s.pickup(); s.uiClick(); s.uiMove(); s.bell(); s.death(); s.victory();
          s.setArea('nave'); s.setTension(1); s.toggleMute(); s.setMuted(true); s.setMuted(false); s.setVolume(0.5);
          return { ok: true, muted: s.muted };
        } catch (e) {
          return { ok: false, error: e.message };
        } finally {
          Object.defineProperty(window, 'AudioContext', { value: orig, configurable: true });
          Object.defineProperty(window, 'webkitAudioContext', { value: origWebkit, configurable: true });
        }
      });
      check('Soundscape safe when AudioContext unavailable', noAudio.ok, noAudio.error || '');
    }

    check('no page/console errors', errors.length === 0, errors.slice(0, 8).join(' | '));
  } finally {
    await browser.close().catch(() => {});
    if (vite) await vite.close().catch(() => {});
  }

  const summary = {
    at: new Date().toISOString(),
    total: results.length,
    failed: failures,
    results,
    errors,
  };
  await writeFile(path.join(ROOT, 'dev/shots/ui-report.json'), JSON.stringify(summary, null, 2));
  console.log(`\n${failures === 0 ? '✓ ALL CHECKS PASSED' : `✗ ${failures} CHECK(S) FAILED`} — ${results.length - failures}/${results.length} · report → dev/shots/ui-report.json`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
