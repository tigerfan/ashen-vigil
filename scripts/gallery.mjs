// Final gallery capture: clean 1600x900 screenshots of key moments.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const exe = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const base = process.env.BASE_URL || 'http://127.0.0.1:4180';
mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist','--hide-scrollbars','--mute-audio','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message.slice(0,200)); });
page.on('console', m => { if (m.type() === 'error') { errs.push(m.text().slice(0,200)); console.log('ERR', m.text().slice(0,220)); } });
const shot = (n) => page.screenshot({ path: `screenshots/${n}.jpg`, type: 'jpeg', quality: 92 });
const ev = (fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => page.waitForTimeout(ms);
async function waitToastGone(max = 16000) {
  try { await page.waitForFunction(() => !document.querySelector('.av-toast.is-visible'), { timeout: max }); } catch { /* ignore */ }
}

// ── 1. Title ────────────────────────────────────────────────────────────────
await page.goto(base + '/?title=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ASHEN?.ready === true, { timeout: 45000 });
await sleep(3400);
await shot('01-title');
console.log('title ok');

// ── 2. Start / HUD ──────────────────────────────────────────────────────────
await page.keyboard.press('Enter');
await sleep(7600);
await waitToastGone(9000);
await sleep(700);
await shot('02-gameplay-start');
console.log('start ok', await ev(() => ({ mode: window.__ASHEN.mode, fps: +window.__ASHEN.getFps().toFixed(1) })));

// ── 3. Death + Rise ─────────────────────────────────────────────────────────
await ev(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 0; a.damagePlayer(200); });
await sleep(2000);
await shot('03-death');
await page.keyboard.press('KeyE');
await sleep(2900);
await waitToastGone(4000);
await shot('04-respawn');
console.log('respawn ok', await ev(() => ({ mode: window.__ASHEN.mode, hp: window.__ASHEN.stats.hp, deaths: window.__ASHEN.stats.deaths })));

// ── 4. Courtyard penitent encounter ─────────────────────────────────────────
await ev(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.teleport(-9.5, 20.8, Math.PI); a.setCamera(0, 0.09, 5.9); a.ui().clearToasts?.(); });
await sleep(3100);
await shot('05-penitent');
console.log('penitent ok');

// ── 5. Boss intro + slam + phase 2 + death (nave) ───────────────────────────
await ev(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.teleport(0, -48.5, Math.PI); a.setCamera(0, 0.09, 5.9); a.ui().clearToasts?.(); });
await sleep(1000);
await shot('06-boss-intro');
await sleep(3300);
await ev(() => { window.__ASHEN.combat._debug.forceBossMove('slam'); });
await sleep(880);
await shot('07-boss-slam');
await sleep(600);
await ev(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.combat._debug.forceBossPhase2(); });
await sleep(1650);
await shot('08-boss-phase2');
await ev(() => { window.__ASHEN.combat._debug.killBoss(); });
await sleep(1750);
await shot('09-boss-death');
await sleep(3000);
console.log('boss ok', await ev(() => ({ dead: window.__ASHEN.gameplay.state.bossDead, bar: !!document.querySelector('.av-boss.is-visible') })));

// ── 6. Kindling the pyres ───────────────────────────────────────────────────
await ev(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.teleport(-13.4, 8.4, -1.25); a.setCamera(-1.25, 0.12, 5.6); a.ui().clearToasts?.(); });
await sleep(1700);
await shot('10-pyre-prompt');
await page.keyboard.press('KeyE');
await sleep(1750);
await shot('11-pyre-lit');
await ev(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.teleport(13.4, 4.2, 1.35); a.setCamera(1.35, 0.12, 5.7); a.ui().clearToasts?.(); });
await sleep(1700);
await shot('12-mourner-prompt');
await page.keyboard.press('KeyE');
await sleep(1750);
await shot('13-mourner-lit');
console.log('pyres ok', await ev(() => ({ lit: window.__ASHEN.gameplay.litCount(), obj: window.__ASHEN.gameplay.getObjective() })));

// ── 7. Altar pyre, crown, ending ────────────────────────────────────────────
await ev(() => { const a = window.__ASHEN; a.teleport(0, -66.8, Math.PI); a.setCamera(0, 0.24, 5.8); a.ui().clearToasts?.(); });
await sleep(1700);
await shot('14-altar-pyre');
await page.keyboard.press('KeyE');
await sleep(1800);
await shot('15-altar-lit');
await ev(() => { const a = window.__ASHEN; a.teleport(0, -69.4, Math.PI); a.setCamera(0, 0.29, 6.0); a.ui().clearToasts?.(); });
await sleep(1800);
await shot('16-crown');
console.log('crown ok', await ev(() => ({ lit: window.__ASHEN.gameplay.litCount(), prompt: document.querySelector('.av-prompt__text')?.textContent })));
await page.keyboard.press('KeyE');
await sleep(4500);
await shot('17-ending');
console.log('ending ok', await ev(() => ({ mode: window.__ASHEN.mode, ending: !!document.querySelector('.av-ending.is-visible') })));
console.log('errors', errs.slice(0, 8));
await browser.close();
