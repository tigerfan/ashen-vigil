// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — knight dev capture / verification harness
//  Usage: node scripts/dev-knight.mjs [--only back,front,...] [--live]
//  Serves dev/knight.html with vite on 127.0.0.1:5182, drives the knight
//  deterministically through window.__DEV, captures 1600×900 PNGs into
//  dev/shots/, and runs cape stability / perf sanity checks.
// ─────────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dev/shots');
const PORT = 5182;
const URL = `http://127.0.0.1:${PORT}/dev/knight.html`;
const EXE = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

const args = process.argv.slice(2);
const onlyArg = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const only = onlyArg ? new Set(onlyArg.split(',')) : null;
const runAll = (name) => !only || only.has(name);
const skipServer = args.includes('--no-server');

async function waitForServer(url, timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

let server = null;
async function ensureServer() {
  if (await waitForServer(URL, 800)) return;
  console.log('[dev-knight] starting vite on port', PORT);
  server = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  });
  server.stdout.on('data', () => {});
  server.stderr.on('data', (d) => { const s = d.toString(); if (!/ready in|Local:/.test(s)) process.stderr.write(s); });
  const ok = await waitForServer(URL, 30000);
  if (!ok) throw new Error('vite dev server did not start');
}
function stopServer() {
  if (server && server.pid) {
    try { process.kill(-server.pid, 'SIGTERM'); } catch { /* ignore */ }
    server = null;
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  if (!skipServer) await ensureServer();
  if (!existsSync(EXE)) throw new Error('Chrome executable not found: ' + EXE);

  const browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(String(e)); console.log('[pageerror]', String(e).slice(0, 500)); });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      const s = m.text();
      if (!/GPU stall|deprecated|WebGL: INVALID|Automatic fallback/.test(s)) console.log(`[${m.type()}]`, s.slice(0, 400));
    }
  });
  const t0 = Date.now();
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('window.__READY === true', null, { timeout: 60000 });
  console.log(`[dev-knight] ready in ${Date.now() - t0} ms`);
  console.log('[texture timings]', JSON.stringify(await page.evaluate(() => ({ total: window.__KNIGHT_TEX_TOTAL, ...window.__KNIGHT_TEX_TIMINGS }))));
  const shot = async (name) => {
    const p = path.join(OUT, `knight-${name}.png`);
    await page.screenshot({ path: p });
    console.log('  saved', path.relative(ROOT, p));
  };
  const dev = (fn, ...a) => page.evaluate(([fn, a]) => window.__DEV[fn](...a), [fn, a]);
  const advance = async (sec, dt = 1 / 60) => {
    await page.evaluate(([sec, dt]) => {
      const D = window.__DEV;
      const n = Math.round(sec / dt);
      for (let i = 0; i < n; i++) D.stepSim(dt, 1);
      D.renderNow();
    }, [sec, dt]);
  };
  const reset = async () => {
    await page.evaluate(() => {
      const D = window.__DEV;
      D.resetAll();
    });
  };

  // ── scenarios ──────────────────────────────────────────────────────────────
  if (runAll('back')) {
    await reset();
    await dev('setCamera', 'back');
    await advance(1.2);
    await shot('back');
  }
  if (runAll('mainCam')) {
    await reset();
    await dev('setCamera', 'mainCam');
    await advance(1.2);
    await shot('main-cam-back');
  }
  if (runAll('mainRun')) {
    await reset();
    await dev('setCamera', 'mainCamRun');
    await page.evaluate(() => window.__DEV.setMotion({ speed: 4.15, sprinting: false }, true));
    await advance(1.4);
    await shot('main-cam-run');
  }
  if (runAll('front')) {
    await reset();
    await dev('setCamera', 'front');
    await advance(1.2);
    await shot('front');
  }
  if (runAll('closeup')) {
    await reset();
    await dev('setCamera', 'closeup');
    await advance(0.8);
    await shot('closeup');
  }
  if (runAll('closeupBack')) {
    await reset();
    await dev('setCamera', 'closeupBack');
    await advance(0.8);
    await shot('closeup-back');
  }
  if (runAll('side')) {
    await reset();
    await dev('setCamera', 'side');
    await advance(0.9);
    await shot('side');
  }
  if (runAll('debug')) {
    const info = await page.evaluate(async () => {
      const D = window.__DEV;
      D.resetAll();
      for (let i = 0; i < 60; i++) D.stepSim(1 / 60, 1);
      const mod = await import('/src/character/materials.js');
      const raw = mod.getRawCanvases();
      const out = {};
      for (const [k, set] of raw) {
        for (const [kk, cv] of Object.entries(set)) {
          if (k === 'blade' || k === 'cape' || (k === 'steel' && kk === 'albedo')) {
            out[`${k}-${kk}`] = cv.toDataURL('image/png');
          }
        }
      }
      return {
        cape: D.knight.cape.debugInfo(),
        tabard: D.knight.tabard.debugInfo(),
        groups: D.knight.model.meshes.map((m) => m.name),
        tris: D.knight.model.tris,
        bucketStats: D.knight.model.bucketStats,
        textures: out,
      };
    });
    console.log('\n[cape]', JSON.stringify(info.cape));
    console.log('[tabard]', JSON.stringify(info.tabard));
    console.log('[meshes]', info.groups.length, 'tris', info.tris);
    {
      const entries = Object.entries(info.bucketStats).sort((a, b) => b[1] - a[1]);
      console.log('[bucket tris]', entries.map(([k, v]) => `${k}:${Math.round(v)}`).join('  '));
    }
    for (const [k, dataUrl] of Object.entries(info.textures)) {
      const b64 = dataUrl.split(',')[1];
      await writeFile(path.join(OUT, `_tex-${k}.png`), Buffer.from(b64, 'base64'));
    }
    console.log('  saved textures');
  }
  if (runAll('walk')) {
    await reset();
    await dev('setCamera', 'runSide');
    await page.evaluate(() => window.__DEV.setMotion({ speed: 1.9 }, true));
    await advance(1.35);
    await shot('walk');
  }
  if (runAll('run')) {
    await reset();
    await dev('setCamera', 'run');
    await page.evaluate(() => window.__DEV.setMotion({ speed: 5.4, sprinting: true }, true));
    await advance(1.25);
    await shot('run');
  }
  if (runAll('runSide')) {
    await reset();
    await dev('setCamera', 'runSide');
    await page.evaluate(() => window.__DEV.setMotion({ speed: 5.4, sprinting: true }, true));
    await advance(1.05);
    await shot('run-side');
  }
  if (runAll('slash')) {
    await reset();
    await dev('setCamera', 'attackFront');
    await advance(0.25);
    await dev('attack');
    await advance(0.34);
    await shot('slash-impact');
    await advance(0.08);
    await shot('slash-follow');
  }
  if (runAll('slashWindup')) {
    await reset();
    await dev('setCamera', 'attackSide');
    await advance(0.25);
    await dev('attack');
    await advance(0.225);
    await shot('slash-windup');
  }
  if (runAll('backhand')) {
    await reset();
    await dev('setCamera', 'attackFront');
    await advance(0.25);
    await dev('attack');
    await advance(0.5);
    await dev('attack');
    await advance(0.28);
    await shot('backhand-impact');
  }
  if (runAll('slam')) {
    await reset();
    await dev('setCamera', 'attackSide');
    await advance(0.25);
    await dev('attack');
    await advance(0.5);
    await dev('attack');
    await advance(0.42);
    await dev('attack');
    await advance(0.41);
    await shot('slam-windup');
    await advance(0.14);
    await shot('slam-impact');
  }
  if (runAll('dodge')) {
    await reset();
    await dev('setCamera', 'dodge');
    await advance(0.25);
    await dev('dodge');
    await advance(0.17);
    await shot('dodge-mid');
    await advance(0.18);
    await shot('dodge-out');
  }
  if (runAll('hurt')) {
    await reset();
    await dev('setCamera', 'attack');
    await advance(0.25);
    await dev('hurt');
    await advance(0.12);
    await shot('hurt');
  }
  if (runAll('death')) {
    await reset();
    await dev('setCamera', 'death');
    await advance(0.3);
    await dev('die');
    await advance(1.9);
    await shot('death');
  }

  // ── metrics / tests ────────────────────────────────────────────────────────
  if (runAll('metrics') || only === null) {
    await reset();
    await advance(0.4);
    const m = await dev('metrics');
    console.log('\n[metrics]', JSON.stringify(m, null, 1));
    await reset();
    await dev('setCamera', 'back');
    const bench = await page.evaluate(() => {
      const D = window.__DEV;
      D.setMotion({ speed: 5.0, sprinting: true }, true);
      D.knight.attack();
      return D.bench(300, 1 / 60);
    });
    console.log('[bench]', JSON.stringify(bench));
    const stab = await page.evaluate(() => {
      const D = window.__DEV;
      const out = [];
      D.resetAll();
      D.setMotion({ speed: 5.0, sprinting: true }, true);
      out.push({ name: 'sprint-10s-60fps', ...D.stability(10, 1 / 60, false) });
      D.resetAll();
      D.setMotion({ speed: 4.0, sprinting: false }, true);
      out.push({ name: 'run-10s-30fps', ...D.stability(10, 1 / 30, false) });
      D.resetAll();
      D.setMotion({ speed: 6.0, sprinting: true }, true);
      out.push({ name: 'sprint-10s-144fps', ...D.stability(10, 1 / 144, false) });
      D.resetAll();
      D.setMotion({ speed: 5.0, sprinting: true }, true);
      out.push({ name: 'sprint-6s-dt-spikes', ...D.stability(6, 1 / 60, true) });
      D.resetAll();
      out.push({ name: 'idle-6s-dt-spikes', ...D.stability(6, 1 / 60, true) });
      D.resetAll();
      const ev = [];
      const orig = window.__DEV.knight;
      // verify combo / callbacks
      return out;
    });
    console.log('[stability]', JSON.stringify(stab, null, 1));
  }

  if (runAll('api')) {
    // functional checks: callbacks & state machine
    const report = await page.evaluate(async () => {
      const D = window.__DEV;
      const K = D.knight;
      const log = [];
      const rec = (label, v) => log.push(`${label}=${JSON.stringify(v)}`);
      D.resetAll();
      D.events.length = 0;
      // attack chain: call attack 3 times with buffering, capture events & state
      const s0 = K.getState();
      rec('idle', { attacking: s0.attacking, canAct: s0.canAct, combo: s0.comboIndex, dead: s0.dead });
      const a1 = K.attack();
      const s1 = K.getState();
      rec('attack1', { ret: a1, attacking: s1.attacking, canAct: s1.canAct, combo: s1.comboIndex });
      // buffer 2 more attacks
      D.stepSim(1 / 60, 12); // 0.2s (before cancelAt)
      const a2 = K.attack(); // queue
      D.stepSim(1 / 60, 30); // 0.7s total -> should have chained to A2 at 0.46
      const s2 = K.getState();
      rec('queued->A2', { queueRet: a2, attacking: s2.attacking, canAct: s2.canAct, combo: s2.comboIndex });
      const a3 = K.attack(); // chain A3 immediately? at t=0.24 of A2 (<cancel) → queue
      D.stepSim(1 / 60, 60); // 1.0s more -> A3 running
      const s3 = K.getState();
      rec('queued->A3', { queueRet: a3, attacking: s3.attacking, canAct: s3.canAct, combo: s3.comboIndex });
      D.stepSim(1 / 60, 70); // finish
      const s4 = K.getState();
      rec('afterCombo', { attacking: s4.attacking, canAct: s4.canAct, combo: s4.comboIndex });
      const evs = D.events.map((e) => `${e.type}${e.data && e.data.index !== undefined ? '#' + e.data.index : ''}`);
      rec('events', evs);
      // dodge
      D.resetAll();
      D.events.length = 0;
      const dRet = K.dodge();
      const sd = K.getState();
      rec('dodge', { ret: dRet, dodging: sd.dodging, canAct: sd.canAct });
      D.stepSim(1 / 60, 60);
      rec('afterDodge', K.getState());
      // hurt
      D.resetAll();
      D.events.length = 0;
      const hRet = K.hurt();
      rec('hurt', { ret: hRet, canAct: K.getState().canAct });
      D.stepSim(1 / 60, 40);
      rec('afterHurt', K.getState());
      // death + revive
      D.resetAll();
      D.events.length = 0;
      const dRet2 = K.die();
      rec('die', { ret: dRet2, state: K.getState() });
      D.stepSim(1 / 60, 150);
      rec('deadHold', K.getState());
      const rRet = K.revive();
      rec('revive', { ret: rRet, state: K.getState() });
      D.stepSim(1 / 60, 90);
      rec('afterRevive', K.getState());
      return { log, events: D.events.map((e) => `${e.type}${e.data && e.data.index !== undefined ? '#' + e.data.index : ''}`) };
    });
    console.log('\n[api]');
    for (const l of report.log) console.log('  ' + l);
    console.log('  ending events:', JSON.stringify(report.events));
  }

  if (errors.length) console.log('\n[pageerrors]', errors.length);
  await browser.close();
  stopServer();
}

main().catch((e) => { console.error(e); stopServer(); process.exit(1); });
