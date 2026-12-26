import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'tools/shots';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: EDGE, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!t.includes('GPU stall')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push(`[PAGEERROR] ${e.stack || e.message}`));
page.on('response', (r) => { if (r.status() >= 400) logs.push(`[HTTP ${r.status()}] ${r.url()}`); });
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
await page.waitForTimeout(600);
await page.screenshot({ path: `${outDir}/01_menu.png` });

await page.click('#mode-cards .mode-card[data-mode="training"]');
await page.click('#btn-deploy');
await page.waitForFunction(() => window.__BH__.state === 'playing' && !window.__BH__.vm.isSwitching, { timeout: 15000 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${outDir}/03_training_rifle.png` });

// ADS
await page.evaluate(() => { window.__BH__.input.adsDown = true; });
await page.waitForFunction(() => window.__BH__.vm.adsT > 0.96, { timeout: 10000 });
await page.screenshot({ path: `${outDir}/04_training_ads.png` });
await page.evaluate(() => { window.__BH__.input.adsDown = false; });
await page.waitForFunction(() => window.__BH__.vm.adsT < 0.05, { timeout: 10000 });

// Inspect
await page.evaluate(() => window.__BH__.game.toggleInspect());
await page.waitForFunction(() => { const v = window.__BH__.vm; return v.inspecting && v.inspecting.t / v.inspecting.dur > 0.32; }, { timeout: 10000 });
await page.screenshot({ path: `${outDir}/05_training_inspect.png` });
await page.waitForFunction(() => !window.__BH__.vm.isInspecting, { timeout: 15000 });

// Switch weapons with wait
for (const id of ['smg', 'pistol', 'knife']) {
  await page.evaluate((wid) => window.__BH__.game.requestSwitch(wid), id);
  await page.waitForFunction((wid) => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === wid; }, id, { timeout: 10000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${outDir}/06_weapon_${id}.png` });
}
// Knife inspect
await page.evaluate(() => window.__BH__.game.toggleInspect());
await page.waitForFunction(() => { const v = window.__BH__.vm; return v.inspecting && v.inspecting.t / v.inspecting.dur > 0.3; }, { timeout: 10000 });
await page.screenshot({ path: `${outDir}/07_knife_inspect.png` });
await page.waitForFunction(() => !window.__BH__.vm.isInspecting, { timeout: 15000 });

const st = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  return { state: g.state, mode: g.modeId, weapon: g.weaponId, vmId: b.vm.currentId, ammo: g.ammo, fps: +g.fps.toFixed(1) };
});
console.log('STATE', JSON.stringify(st));
console.log('LOGS:\n' + logs.join('\n'));
await browser.close();
