// Dev screenshot harness for architecture modules.
// Usage: node scripts/dev-architect.mjs [view1,view2,...] [query-string]
// Requires `npx vite --host 127.0.0.1 --port 5181` running in the repo root.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const exe = '/Users/tigerfan/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const argViews = process.argv[2] ? process.argv[2].split(',').filter(Boolean) : ['start'];
const query = process.argv[3] || '';
const port = process.env.DEV_PORT || '5181';
const outDir = path.resolve('dev/shots');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') {
    const t = m.text();
    if (!t.includes('GPU stall') && !t.includes('WebGL: INVALID')) console.log(`[console:${m.type()}]`, t.slice(0, 500));
  }
});
page.on('pageerror', (e) => { errors.push(e); console.log('[pageerror]', String(e?.stack || e).slice(0, 1200)); });

const url = `http://127.0.0.1:${port}/dev/architect.html${query ? (query.startsWith('?') ? query : '?' + query) : ''}`;
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
try {
  await page.waitForFunction(() => window.__READY === true, { timeout: 180000 });
} catch (e) {
  console.log('TIMEOUT waiting for ready');
  console.log(await page.evaluate(() => document.getElementById('hud')?.textContent || '(no hud)'));
  await page.screenshot({ path: path.join(outDir, 'error.png') });
  await browser.close();
  process.exit(1);
}
await page.waitForTimeout(900);
const stats = await page.evaluate(() => window.__STATS);
console.log('STATS', JSON.stringify(stats, null, 1));
for (const v of argViews) {
  if (v === 'none') continue;
  await page.evaluate((v) => { window.__setView(v); }, v);
  await page.waitForTimeout(550);
  const name = (query.includes('test=') ? 'test-' : '') + v + '.png';
  await page.screenshot({ path: path.join(outDir, name) });
  console.log('saved', path.join(outDir, name));
}
await browser.close();
if (errors.length) process.exit(2);
