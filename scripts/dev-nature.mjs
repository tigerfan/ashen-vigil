// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — Nature dev screenshot harness
//  Serves the repo with Vite on :5183 (spawns it if not already running), opens
//  dev/nature.html in headless Chromium (Metal ANGLE) and captures the views.
//
//  Usage:
//    node scripts/dev-nature.mjs                 # all default views
//    node scripts/dev-nature.mjs --views=start,water,causeway
//    node scripts/dev-nature.mjs --q=high --w=1600 --h=900
//    node scripts/dev-nature.mjs --real          # load real world modules (cathedral/statues/props)
//    node scripts/dev-nature.mjs --main          # screenshot the real main page
//                                                # (http://127.0.0.1:5174/?play=1&photo=1)
// ─────────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const EXE = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const ROOT = new URL('..', import.meta.url).pathname;
const PORT = 5183;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = `${ROOT}dev/shots`;
if (!existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? true] : [a, true];
  }),
);
const quality = args.q || 'high';
const W = Number(args.w || 1600);
const H = Number(args.h || 900);
const mainMode = !!args.main;
const DEFAULT_VIEWS = ['start', 'water', 'causeway', 'tree', 'facade', 'portal', 'knight', 'back', 'arcade', 'refl'];
const views = args.views ? String(args.views).split(',') : (mainMode ? ['main'] : DEFAULT_VIEWS);

async function waitHttp(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch { /* keep waiting */ }
    await sleep(250);
  }
  return false;
}

// ── Ensure the Vite dev server is running ────────────────────────────────────
let viteProc = null;
if (!mainMode) {
  const up = await waitHttp(BASE + '/', 800);
  if (!up) {
    console.log('[dev-nature] starting vite on :' + PORT);
    viteProc = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
      cwd: ROOT, stdio: 'ignore', detached: false,
    });
    const ok = await waitHttp(BASE + '/', 30000);
    if (!ok) {
      console.error('[dev-nature] vite failed to start');
      viteProc.kill();
      process.exit(1);
    }
  }
}

const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`[console.error] ${m.text().slice(0, 700)}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message.slice(0, 700)}`));

const url = mainMode
  ? (args.url || 'http://127.0.0.1:5174/?play=1&photo=1&debug=1')
  : `${BASE}/dev/nature.html?q=${quality}${args.debug ? '&debug=1' : ''}${args.real ? '&real=1' : ''}`;
console.log('[dev-nature] opening', url);
await page.goto(url, { waitUntil: 'load', timeout: 60000 });

if (mainMode) {
  try {
    await page.waitForFunction(() => window.__READY === true, null, { timeout: 50000 });
  } catch { errors.push('READY timeout'); }
  await page.waitForTimeout(2600);
  const out = `${SHOTS}/nature-main.png`;
  await page.screenshot({ path: out });
  const info = await page.evaluate(() => {
    const w = window.__ASHEN?.world;
    return {
      veg: w?.vegetation?.stats,
      water: w?.water?.stats ? { rt: [w.water.reflectionRT.width, w.water.reflectionRT.height], ms: w.water.stats.reflectionMs } : null,
      info: window.__ASHEN ? { calls: window.__ASHEN.renderer.info.render.calls, tris: window.__ASHEN.renderer.info.render.triangles } : null,
    };
  });
  console.log('[dev-nature] saved', out);
  console.log('[dev-nature] info', JSON.stringify(info));
} else {
  try {
    await page.waitForFunction(() => window.__NATURE?.ready === true, null, { timeout: 60000 });
  } catch {
    errors.push('READY timeout');
  }
  await page.waitForTimeout(1200);

  let lastStats = null;
  for (const view of views) {
    await page.evaluate((v) => window.__NATURE.setView(v), view);
    await page.waitForTimeout(view === 'start' || view === 'refl' ? 1900 : 1500);
    const out = `${SHOTS}/nature-${view}.png`;
    await page.screenshot({ path: out });
    lastStats = await page.evaluate(() => window.__NATURE.getStats());
    console.log(`[dev-nature] ${view} → ${out} · ${lastStats.fps} fps · refl ${lastStats.water.rt.join('x')} (${lastStats.water.ms} ms) · veg ${(lastStats.vegTris / 1000).toFixed(0)}k tris · terrain ${(lastStats.terrainTris / 1000).toFixed(0)}k tris`);
  }
  if (lastStats) {
    const parts = lastStats.parts.map((p) => `${p.tag}:${p.name}=${p.tris}${p.inst > 1 ? `×${p.inst}` : ''}`).join('  ');
    console.log('[dev-nature] parts:', parts);
    console.log('[dev-nature] colliders:', JSON.stringify(lastStats.colliders), 'veg:', JSON.stringify(lastStats.veg));
  }
}

if (errors.length) {
  console.log('[dev-nature] ERRORS:');
  for (const e of errors) console.log('  ' + e);
} else {
  console.log('[dev-nature] no console errors');
}

await browser.close();
if (viteProc) viteProc.kill();
