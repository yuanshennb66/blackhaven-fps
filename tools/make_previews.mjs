import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5173/tools/weapon-preview.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => typeof window.loadAll === 'function', { timeout: 20000 });
await page.evaluate(() => window.loadAll());
fs.mkdirSync('public/assets/ui', { recursive: true });
for (const id of ['rifle', 'm4a1', 'm4a4', 'ak47', 'smg', 'mac10', 'mp9', 'pistol', 'usp', 'deagle', 'awp', 'g3sg1', 'ssg08', 'knife', 'dagger', 'butterfly', 'karambit', 'talon', 'katana']) {
  const dataUrl = await page.evaluate((wid) => window.renderWeapon(wid), id);
  const b64 = dataUrl.split(',')[1];
  fs.writeFileSync(`public/assets/ui/weapon_${id}.png`, Buffer.from(b64, 'base64'));
  console.log('saved', id, Buffer.from(b64, 'base64').length);
}
await browser.close();
