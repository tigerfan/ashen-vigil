import { chromium } from 'playwright-core';
const exe = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const base = process.env.BASE_URL || 'http://127.0.0.1:4180';
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal','--enable-webgl','--ignore-gpu-blocklist','--hide-scrollbars','--mute-audio','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message.slice(0,200)); });
page.on('console', m => { if (m.type() === 'error') { errs.push(m.text().slice(0,200)); console.log('ERR', m.text().slice(0,200)); } });
// Wallpaper: photo mode (HUD hidden)
await page.goto(base + '/?play=1&photo=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ASHEN?.ready === true, { timeout: 45000 });
await page.waitForTimeout(9000);
await page.screenshot({ path: 'screenshots/00-wallpaper.jpg', type: 'jpeg', quality: 92 });
console.log('wallpaper ok');
// Pause + controls from normal play
await page.goto(base + '/?play=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ASHEN?.ready === true, { timeout: 45000 });
await page.waitForTimeout(8000);
await page.keyboard.press('Escape');
await page.waitForTimeout(1100);
await page.screenshot({ path: 'screenshots/18-pause.jpg', type: 'jpeg', quality: 92 });
await page.click('.av-pause [data-action="controls"]');
await page.waitForTimeout(900);
await page.screenshot({ path: 'screenshots/19-controls.jpg', type: 'jpeg', quality: 92 });
console.log('pause/controls ok, mode:', await page.evaluate(() => window.__ASHEN.mode));
console.log('errors', errs.slice(0,4));
await browser.close();
