// ─────────────────────────────────────────────────────────────────────────────
//  ASHEN VIGIL — combat dev driver
//  Starts Vite on :5185, opens dev/combat.html in Playwright Chromium (Metal),
//  runs the scripted 40 s simulation and captures key-moment screenshots at
//  1600×900 into dev/shots/combat-*.png.
//
//  Usage:  node scripts/dev-combat.mjs [--shots] [--sim] [--only=name,name]
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = path.join(ROOT, 'dev', 'shots');
const PORT = 5185;
const URL = `http://127.0.0.1:${PORT}/dev/combat.html`;
const EXE = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

const args = process.argv.slice(2);
const doShots = args.includes('--shots') || !args.includes('--sim');
const doSim = args.includes('--sim') || !args.includes('--shots');
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice(7).split(',').map((s) => s.trim()).filter(Boolean) : null;

function log(...a) { console.log('[combat-dev]', ...a); }

async function serverUp() {
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch { return false; }
}

let viteProc = null;
async function ensureVite() {
  if (await serverUp()) { log('Vite already running on', PORT); return; }
  log('Starting Vite on', PORT);
  viteProc = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });
  viteProc.stdout.on('data', (d) => { const s = String(d); if (s.includes('ready') || s.includes('Local')) log('vite:', s.trim().split('\n')[0]); });
  viteProc.stderr.on('data', (d) => { const s = String(d); if (!s.includes('ExperimentalWarning')) log('vite err:', s.trim().slice(0, 300)); });
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await serverUp()) { log('Vite ready'); return; }
  }
  throw new Error('Vite did not become ready on port ' + PORT);
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  await ensureVite();

  const browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-gpu-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (msg) => {
    const t = msg.text();
    if (msg.type() === 'error') { errors.push(t); console.log('[page error]', t); }
    else if (msg.type() === 'warning' && !t.includes('THREE.WebGLRenderer')) console.log('[page warn]', t.slice(0, 240));
    else if (t.startsWith('[dev]')) console.log(t);
  });
  page.on('pageerror', (err) => { errors.push(String(err)); console.log('[pageerror]', String(err).slice(0, 600)); });

  log('Opening', URL);
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  try {
    await page.waitForFunction(() => window.__DEV && window.__DEV.ready === true, null, { timeout: 90000 });
  } catch (e) {
    console.error('Page failed to become ready. Errors:', errors);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'combat-error.png') });
    await browser.close();
    if (viteProc) viteProc.kill();
    process.exit(1);
  }
  await page.evaluate(() => window.__DEV.pause());
  log('Page ready');

  // ── Screenshots ──────────────────────────────────────────────────────────
  async function shot(name, fn) {
    if (only && !only.some((o) => name.includes(o))) return;
    const t0 = Date.now();
    const info = await page.evaluate(fn);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    const file = path.join(SHOTS_DIR, `combat-${name}.png`);
    await page.screenshot({ path: file });
    log(`shot ${name} -> dev/shots/combat-${name}.png (${Date.now() - t0}ms)`, info ? JSON.stringify(info) : '');
  }

  if (doShots) {
    // 1. Dormant penitent in the flooded court
    await shot('court-dormant', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(0, 22.5, Math.PI);
      D.orbitCam({ tx: -9.5, ty: 1.0, tz: 13.0, dist: 4.6, yaw: 70, pitch: 7 });
      D.step(24, 1 / 60);
      return D.stats();
    });

    // 2. Wide court overview: causeway, facade, statues, both penitents
    await shot('court-overview', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(0, 21.5, Math.PI);
      D.orbitCam({ tx: -1.5, ty: 2.6, tz: 9.5, dist: 16.5, yaw: 8, pitch: 10, fov: 62 });
      D.step(30, 1 / 60);
      return D.stats();
    });

    // 3. Penitent closeup (materials / antlers / mask)
    await shot('penitent-closeup', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(0, 24, Math.PI);
      D.orbitCam({ tx: -9.5, ty: 1.22, tz: 13.0, dist: 2.75, yaw: 58, pitch: 4 });
      D.step(20, 1 / 60);
      return D.stats();
    });

    // 4. Wake / rise
    await shot('penitent-wake', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(-6.6, 15.4, Math.PI);
      D.step(43, 1 / 60); // waking ≈ 0.7 s
      const e = D.combat.enemies[0];
      D.orbitCam({ tx: e.x, ty: e.y + 1.0, tz: e.z, dist: 4.5, yaw: 72, pitch: 7 });
      D.step(2, 1 / 60);
      return { state: e.state, t: +e.timer.toFixed(2) };
    });

    // 5. Cleave windup with telegraph arc + blade glow
    await shot('penitent-windup', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(-7.6, 15.2, Math.PI);
      D.step(100, 1 / 60);
      D.debug.forcePenitentAttack(0, 'cleave');
      D.step(37, 1 / 60); // windup ≈ 0.62 s
      const e = D.combat.enemies[0];
      const yawToP = Math.atan2(D.player.pos.x - e.x, D.player.pos.z - e.z) * 180 / Math.PI;
      D.orbitCam({ tx: e.x, ty: e.y + 1.05, tz: e.z, dist: 5.4, yaw: yawToP + 38, pitch: 12 });
      D.step(2, 1 / 60);
      return { state: e.state, t: e.attack ? +e.attack.t.toFixed(2) : null };
    });

    // 6. Cleave hit frame: slash trail + player hit sparks
    await shot('penitent-hit', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(-7.6, 15.2, Math.PI);
      D.step(100, 1 / 60);
      D.debug.forcePenitentAttack(0, 'cleave');
      D.step(46, 1 / 60); // ≈ 0.77 s → just after hit
      const e = D.combat.enemies[0];
      const yawToP = Math.atan2(D.player.pos.x - e.x, D.player.pos.z - e.z) * 180 / Math.PI;
      D.orbitCam({ tx: (e.x + D.player.pos.x) / 2, ty: e.y + 1.05, tz: (e.z + D.player.pos.z) / 2, dist: 5.2, yaw: yawToP + 56, pitch: 11 });
      D.step(2, 1 / 60);
      return { dmg: D.log.damage.length, trail: true };
    });

    // 7. Penitent flinch / hit reaction from player heavy hit
    await shot('penitent-flinch', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(-7.9, 14.8, Math.PI);
      D.step(100, 1 / 60);
      const e = D.combat.enemies[0];
      D.setPlayer(e.x + 1.9 * Math.sin(e.yaw), e.z + 1.9 * Math.cos(e.yaw), e.yaw + Math.PI);
      D.setPlayerYawToward(e.x, e.z);
      D.step(2, 1 / 60);
      D.attack(2);
      D.step(3, 1 / 60);
      const yawToP = Math.atan2(D.player.pos.x - e.x, D.player.pos.z - e.z) * 180 / Math.PI;
      D.orbitCam({ tx: e.x, ty: e.y + 1.15, tz: e.z, dist: 4.0, yaw: yawToP + 42, pitch: 6 });
      D.step(2, 1 / 60);
      return { state: e.state, flash: +e.flash.toFixed(2), hp: e.hp };
    });

    // 8. Death dissolve into ash/embers
    await shot('penitent-death', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(-7.9, 14.8, Math.PI);
      D.step(100, 1 / 60);
      const e = D.combat.enemies[0];
      for (let i = 0; i < 3 && e.alive; i++) {
        D.setPlayer(e.x + 1.8 * Math.sin(e.yaw), e.z + 1.8 * Math.cos(e.yaw), e.yaw + Math.PI);
        D.setPlayerYawToward(e.x, e.z);
        D.step(2, 1 / 60);
        D.attack(i);
        D.step(6, 1 / 60);
      }
      D.step(48, 1 / 60); // ≈ 0.8 s into dissolve
      const yawToP = Math.atan2(D.player.pos.x - e.x, D.player.pos.z - e.z) * 180 / Math.PI;
      D.orbitCam({ tx: e.x, ty: e.y + 0.95, tz: e.z, dist: 4.6, yaw: yawToP + 44, pitch: 9 });
      D.step(2, 1 / 60);
      return { state: e.state, dissolve: +e.dissolve.toFixed(2), alive: e.alive };
    });

    // 9. Boss dormant before the altar
    await shot('boss-dormant', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.orbitCam({ tx: 0, ty: 2.35, tz: -58.0, dist: 8.6, yaw: 16, pitch: 6 });
      D.step(40, 1 / 60);
      return { boss: D.combat.boss.state, stats: D.stats() };
    });

    // 10. Boss closeup (materials, crown, antlers, core)
    await shot('boss-closeup', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.orbitCam({ tx: 0, ty: 2.35, tz: -58.0, dist: 4.1, yaw: 26, pitch: 3 });
      D.step(36, 1 / 60);
      return D.stats();
    });

    // 11. Boss intro roar
    await shot('boss-intro', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(0, -47.2, Math.PI);
      D.step(139, 1 / 60); // intro ≈ 2.32 s (roar peak + shockwave)
      D.orbitCam({ tx: 0, ty: 2.9, tz: -58.4, dist: 8.8, yaw: 13, pitch: 5 });
      D.step(2, 1 / 60);
      return { intro: D.log.bossIntro.length, state: D.combat.boss.state, t: +D.combat.boss.timer.toFixed(2) };
    });

    // 12. Boss slam windup (telegraphed ring)
    await shot('boss-slam', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -53.5, Math.PI);
      D.step(12, 1 / 60);
      D.debug.forceBossMove('slam');
      D.step(55, 1 / 60); // ≈ 0.92 s
      const b = D.combat.boss;
      const yawToP = Math.atan2(D.player.pos.x - b.x, D.player.pos.z - b.z) * 180 / Math.PI;
      D.orbitCam({ tx: (b.x + D.player.pos.x) / 2, ty: b.y + 2.2, tz: (b.z + D.player.pos.z) / 2 + 0.3, dist: 8.8, yaw: yawToP + 42, pitch: 13 });
      D.step(2, 1 / 60);
      return { t: +b.attack.t.toFixed(2), move: b.attack.move };
    });

    // 13. Boss slam impact
    await shot('boss-slam-impact', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -53.5, Math.PI);
      D.step(12, 1 / 60);
      D.debug.forceBossMove('slam');
      D.step(69, 1 / 60); // ≈ 1.15 s → impact + shockwave + trail
      const b = D.combat.boss;
      const yawToP = Math.atan2(D.player.pos.x - b.x, D.player.pos.z - b.z) * 180 / Math.PI;
      D.orbitCam({ tx: (b.x + D.player.pos.x) / 2, ty: b.y + 2.0, tz: (b.z + D.player.pos.z) / 2 + 0.4, dist: 9.4, yaw: yawToP + 44, pitch: 14 });
      D.step(2, 1 / 60);
      return { t: +b.attack.t.toFixed(2), dmg: D.log.damage.length };
    });

    // 14. Boss sweep telegraph
    await shot('boss-sweep', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(1.5, -54.6, Math.PI);
      D.step(14, 1 / 60);
      D.debug.forceBossMove('sweep');
      D.step(50, 1 / 60); // ≈ 0.83 s
      const b = D.combat.boss;
      const yawToP = Math.atan2(D.player.pos.x - b.x, D.player.pos.z - b.z) * 180 / Math.PI;
      D.orbitCam({ tx: (b.x + D.player.pos.x) / 2, ty: b.y + 1.9, tz: (b.z + D.player.pos.z) / 2, dist: 10.5, yaw: yawToP + 48, pitch: 18 });
      D.step(2, 1 / 60);
      return { t: +b.attack.t.toFixed(2), move: b.attack.move };
    });

    // 15. Boss sweep impact (trail)
    await shot('boss-sweep-impact', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(1.5, -54.6, Math.PI);
      D.step(14, 1 / 60);
      D.debug.forceBossMove('sweep');
      D.step(60, 1 / 60); // ≈ 1.0 s
      const b = D.combat.boss;
      const yawToP = Math.atan2(D.player.pos.x - b.x, D.player.pos.z - b.z) * 180 / Math.PI;
      D.orbitCam({ tx: (b.x + D.player.pos.x) / 2, ty: b.y + 1.9, tz: (b.z + D.player.pos.z) / 2, dist: 10.5, yaw: yawToP + 52, pitch: 18 });
      D.step(2, 1 / 60);
      return { t: +b.attack.t.toFixed(2), dmg: D.log.damage.length };
    });

    // 16. Boss lunge windup (lane telegraph)
    await shot('boss-lunge', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -49.6, Math.PI);
      D.step(14, 1 / 60);
      D.debug.forceBossMove('lunge');
      D.step(36, 1 / 60); // ≈ 0.6 s
      const b = D.combat.boss;
      D.orbitCam({ tx: 0, ty: 2.1, tz: -53.4, dist: 10.5, yaw: 64, pitch: 15 });
      D.step(2, 1 / 60);
      return { t: +b.attack.t.toFixed(2), x: +b.x.toFixed(2), z: +b.z.toFixed(2) };
    });

    // 17. Boss lunge dash
    await shot('boss-lunge-dash', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -49.6, Math.PI);
      D.step(14, 1 / 60);
      D.debug.forceBossMove('lunge');
      D.step(52, 1 / 60); // ≈ 0.87 s → mid dash
      D.orbitCam({ tx: 0, ty: 2.0, tz: -52.8, dist: 10.5, yaw: 68, pitch: 14 });
      D.step(2, 1 / 60);
      return { t: +D.combat.boss.attack.t.toFixed(2), x: +D.combat.boss.x.toFixed(2), z: +D.combat.boss.z.toFixed(2) };
    });

    // 18. Boss phase-2 transition roar
    await shot('boss-phase2', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -52.0, Math.PI);
      D.step(12, 1 / 60);
      D.debug.forceBossPhase2();
      D.step(76, 1 / 60); // phaseShift ≈ 1.27 s (roar peak, teal burst)
      D.orbitCam({ tx: 0, ty: 2.9, tz: -58.2, dist: 9.4, yaw: 17, pitch: 6 });
      D.step(2, 1 / 60);
      return { state: D.combat.boss.state, t: +D.combat.boss.timer.toFixed(2), phase: D.combat.boss.phase };
    });

    // 19. Boss phase-2 spectral wave
    await shot('boss-wave', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -52.0, Math.PI);
      D.step(12, 1 / 60);
      D.debug.forceBossPhase2();
      D.step(150, 1 / 60); // phase shift done
      D.setPlayer(0.0, -50.4, Math.PI);
      D.step(14, 1 / 60);
      D.debug.forceBossMove('wave');
      D.step(68, 1 / 60); // waves just launched
      D.orbitCam({ tx: 0, ty: 2.55, tz: -53.8, dist: 9.2, yaw: 62, pitch: 12 });
      D.step(2, 1 / 60);
      return { waves: D.fx.waves.length, move: D.combat.boss.attack?.move };
    });

    // 20. Boss double slam (second ring)
    await shot('boss-double-slam', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -53.4, Math.PI);
      D.step(12, 1 / 60);
      D.debug.forceBossPhase2();
      D.step(150, 1 / 60);
      D.setPlayer(0.0, -53.6, Math.PI);
      D.step(10, 1 / 60);
      D.debug.forceBossMove('doubleSlam');
      D.step(94, 1 / 60); // first impact done, second slam winding up
      const b = D.combat.boss;
      const yawToP = Math.atan2(D.player.pos.x - b.x, D.player.pos.z - b.z) * 180 / Math.PI;
      D.orbitCam({ tx: (b.x + D.player.pos.x) / 2, ty: b.y + 2.1, tz: (b.z + D.player.pos.z) / 2 + 0.4, dist: 9.3, yaw: yawToP + 42, pitch: 14 });
      D.step(2, 1 / 60);
      return { t: b.attack ? +b.attack.t.toFixed(2) : null, move: b.attack?.move, state: b.state };
    });

    // 21. Boss death dissolve
    await shot('boss-death', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -54.6, Math.PI);
      D.step(14, 1 / 60);
      D.debug.setBossHp(24);
      D.setPlayerYawToward(D.combat.boss.x, D.combat.boss.z);
      D.attack(2);
      D.step(72, 1 / 60); // dying ≈ 1.2 s (burst at 0.82 s)
      D.orbitCam({ tx: 0, ty: 2.5, tz: -58.2, dist: 8.8, yaw: 21, pitch: 7 });
      D.step(2, 1 / 60);
      return { state: D.combat.boss.state, dissolve: +D.combat.boss.dissolve.toFixed(2), defeated: D.log.bossDefeated.length };
    });

    // 22. Boss death late dissolve
    await shot('boss-death-late', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(2.2, -44.0, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.0, -54.6, Math.PI);
      D.step(14, 1 / 60);
      D.debug.setBossHp(24);
      D.setPlayerYawToward(D.combat.boss.x, D.combat.boss.z);
      D.attack(2);
      D.step(132, 1 / 60); // dying ≈ 2.2 s
      D.orbitCam({ tx: 0, ty: 2.2, tz: -58.2, dist: 8.6, yaw: 24, pitch: 8 });
      D.step(2, 1 / 60);
      return { state: D.combat.boss.state, dissolve: +D.combat.boss.dissolve.toFixed(2) };
    });

    // 23. Nave overview with both penitents + dormant Warden
    await shot('nave-overview', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(0, -25.5, Math.PI);
      D.orbitCam({ tx: 0, ty: 3.3, tz: -47.0, dist: 16.0, yaw: 6, pitch: 12, fov: 62 });
      D.step(40, 1 / 60);
      return D.stats();
    });

    // 24. Nave penitent + Warden in one frame (mid-fight beauty)
    await shot('nave-fight', () => {
      const D = window.__DEV;
      D.resetAll();
      D.setPlayer(0, -25.5, Math.PI);
      D.step(4, 1 / 60);
      D.debug.skipBossIntro();
      D.setPlayer(0.4, -44.8, Math.PI);
      D.step(60, 1 / 60);
      D.orbitCam({ tx: -1.0, ty: 2.7, tz: -51.5, dist: 11.5, yaw: 26, pitch: 9 });
      D.step(2, 1 / 60);
      return { boss: D.combat.boss.state };
    });
  }

  // ── Scripted simulation ──────────────────────────────────────────────────
  let simReport = null;
  if (doSim) {
    log('Running 48s scripted simulation (covers dormant → court → nave → boss phases → death → reset)…');
    simReport = await page.evaluate(() => window.__DEV.runSim(48));
    const r = simReport;
    console.log('\n════════ SIM REPORT ════════');
    console.log('ok:', r.ok, '| simTime:', r.simTime, 's | steps:', r.steps, '| real:', r.durationRealMs, 'ms');
    console.log('phases:', r.phases.join(' → '));
    console.log('checks:', r.checks.filter((c) => c.ok).length + '/' + r.checks.length, 'passed');
    if (r.failures.length) {
      console.log('FAILURES:');
      for (const f of r.failures) console.log('  ✗', f);
    }
    if (r.errors.length) { console.log('ERRORS:'); for (const e of r.errors) console.log('  !', e.slice(0, 800)); }
    console.log('damage events:', r.dmgSummary.length, JSON.stringify(r.dmgSummary));
    console.log('boss states:', JSON.stringify(r.bossLog));
    console.log('boss attack moves seen:', (r.bossAttackMoves || []).join(', '));
    console.log('bounds:', JSON.stringify(r.bounds));
    console.log('hits total:', r.checks.filter((c) => c.name.includes('hit') && c.ok).length);
    console.log('═══════════════════════════\n');
    const outFile = path.join(SHOTS_DIR, '..', 'combat-sim-report.json');
    const fs = await import('node:fs');
    fs.writeFileSync(path.join(ROOT, 'dev', 'combat-sim-report.json'), JSON.stringify(r, null, 2));
    log('wrote dev/combat-sim-report.json');
  }

  // ── Final stats & error check ────────────────────────────────────────────
  const stats = await page.evaluate(() => {
    const D = window.__DEV;
    D.resetAll();
    D.setPlayer(0, 22.5, Math.PI);
    D.orbitCam({ tx: -9.5, ty: 1.15, tz: 13.0, dist: 6.4, yaw: 62, pitch: 7 });
    D.step(20, 1 / 60);
    return D.stats();
  });
  log('court draw stats:', JSON.stringify(stats));
  if (errors.length) {
    console.log('\nPAGE ERRORS (' + errors.length + '):');
    for (const e of errors) console.log(' -', e.slice(0, 500));
  } else {
    log('No page errors.');
  }

  await browser.close();
  if (viteProc) { viteProc.kill(); }
  if (simReport && !simReport.ok) process.exitCode = 2;
  if (errors.length) process.exitCode = 3;
}

main().catch((e) => {
  console.error(e);
  if (viteProc) viteProc.kill();
  process.exit(1);
});
