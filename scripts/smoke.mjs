// Production smoke QA: title → start → move/attack/dodge → pause/resume → beacon → boss → crown → ending.
import { chromium } from 'playwright-core';
const exe = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const base = process.env.BASE_URL || 'http://127.0.0.1:4180';
const checks = [];
const ok = (name, cond, detail = '') => { checks.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist','--hide-scrollbars','--mute-audio','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = [];
page.on('pageerror', e => { errs.push('pageerror: ' + e.message); });
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
page.on('requestfailed', r => { if (!r.url().startsWith('data:')) errs.push('reqfail: ' + r.url()); });
const t0 = Date.now();
await page.goto(base + '/?title=1&debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ASHEN?.ready === true, { timeout: 45000 });
const bootMs = Date.now() - t0;
ok('boot ready', bootMs < 12000, `${bootMs} ms`);
await page.waitForTimeout(1500);
ok('title visible over live scene', await page.evaluate(() => !!document.querySelector('.av-title.is-visible') && document.querySelectorAll('canvas').length === 1));
// external network requests?
const external = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(u => !u.startsWith(location.origin) && !u.startsWith('data:')));
ok('no external assets requested', external.length === 0, external.slice(0, 3).join(', '));
// Start with Enter
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__ASHEN?.mode === 'playing', { timeout: 12000 });
ok('title → intro → playing', true);
await page.waitForTimeout(1500);
ok('HUD visible', await page.evaluate(() => !!document.querySelector('.av-hud.is-visible')));
// Movement, attack, dodge
const p0 = await page.evaluate(() => ({ ...window.__ASHEN.controller.state.pos }));
await page.keyboard.down('KeyW'); await page.waitForTimeout(1100); await page.keyboard.up('KeyW');
const p1 = await page.evaluate(() => ({ ...window.__ASHEN.controller.state.pos }));
ok('WASD movement', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 2.5, `moved ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)} m`);
await page.keyboard.press('KeyJ'); await page.waitForTimeout(300);
const attacking = await page.evaluate(() => window.__ASHEN.knight.getState().attacking);
await page.waitForTimeout(750);
const movedAfter = await page.evaluate(() => window.__ASHEN.knight.getState().attacking);
ok('attack triggers animation', attacking === true && movedAfter === false);
await page.keyboard.press('Space'); await page.waitForTimeout(160);
ok('dodge triggers', await page.evaluate(() => window.__ASHEN.knight.getState().dodging));
await page.waitForTimeout(900);
// Pause / resume
await page.keyboard.press('Escape'); await page.waitForTimeout(700);
ok('Esc pauses', await page.evaluate(() => window.__ASHEN.mode === 'paused' && !!document.querySelector('.av-pause.is-visible')));
await page.click('#av-btn-resume'); await page.waitForTimeout(700);
ok('Resume returns to play', await page.evaluate(() => window.__ASHEN.mode === 'playing' && !document.querySelector('.av-pause.is-visible')));
// Beacon flow
await page.evaluate(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.teleport(-13.4, 8.4, -1.25); a.setCamera(-1.25, 0.12, 5.6); });
await page.waitForTimeout(1200);
const prompt = await page.evaluate(() => document.querySelector('.av-prompt__text')?.textContent);
ok('beacon interaction prompt', /Kindle the Pyre/.test(prompt || ''), prompt);
await page.keyboard.press('KeyE'); await page.waitForTimeout(1500);
ok('beacon kindles', await page.evaluate(() => window.__ASHEN.gameplay.litCount() === 1 && window.__ASHEN.gameplay.beacons[0].lit));
ok('HUD objective updates', await page.evaluate(() => /1 \/ 3/.test(document.querySelector('.av-objective')?.textContent || document.querySelector('.av-hud')?.innerText || '')));
// Boss
await page.evaluate(() => { const a = window.__ASHEN; a.controller.state.invulnerable = 999; a.teleport(0, -48.5, Math.PI); a.setCamera(0, 0.09, 5.9); });
await page.waitForFunction(() => window.__ASHEN?.combat?.boss?.aggro === true, null, { timeout: 8000 });
await page.waitForTimeout(600);
ok('boss wakes + intro/bar', await page.evaluate(() => !!document.querySelector('.av-boss.is-visible') || !!document.querySelector('.av-boss-intro.is-visible')));
await page.waitForTimeout(3500);
await page.evaluate(() => { window.__ASHEN.combat._debug.killBoss(); });
await page.waitForFunction(() => window.__ASHEN?.gameplay?.state?.bossDead === true, { timeout: 8000 });
ok('boss defeat updates state', await page.evaluate(() => window.__ASHEN.stats.runes >= 1800));
await page.waitForTimeout(600);
// Complete ritual via hooks for ending check
await page.evaluate(() => { const a = window.__ASHEN; a.gameplay.ignite('mourner'); a.controller.state.invulnerable = 999; a.teleport(0, -66.8, Math.PI); a.setCamera(0, 0.24, 5.8); });
await page.waitForTimeout(1400);
await page.keyboard.press('KeyE'); await page.waitForTimeout(1600);
ok('all three pyres lit', await page.evaluate(() => window.__ASHEN.gameplay.allLit() === true));
ok('crown revealed', await page.evaluate(() => window.__ASHEN.gameplay.crown.visible === true));
await page.evaluate(() => { const a = window.__ASHEN; a.teleport(0, -69.4, Math.PI); a.setCamera(0, 0.29, 6.0); });
await page.waitForTimeout(1400);
await page.keyboard.press('KeyE');
await page.waitForFunction(() => window.__ASHEN?.mode === 'ending', { timeout: 5000 });
await page.waitForTimeout(2400);
ok('ending overlay', await page.evaluate(() => !!document.querySelector('.av-ending.is-visible') && document.querySelector('.av-ending__title')?.textContent.includes('ECLIPSE')));
const fps = await page.evaluate(() => window.__ASHEN.getFps());
ok('no runtime errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(`\n${checks.filter(c => c.ok).length}/${checks.length} checks passed.`);
await browser.close();
process.exit(checks.every(c => c.ok) ? 0 : 1);
