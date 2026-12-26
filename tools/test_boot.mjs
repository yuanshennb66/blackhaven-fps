import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'tools/shots';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[PAGEERROR] ${e.stack || e.message}`));
page.on('requestfailed', (r) => logs.push(`[REQFAIL] ${r.url()} ${r.failure()?.errorText}`));

await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
try {
  await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
} catch (e) {
  logs.push(`[WAITFAIL] ${e.message}`);
}
await page.waitForTimeout(1800);
await page.screenshot({ path: `${outDir}/01_menu.png` });
const info = await page.evaluate(() => {
  const b = window.__BH__;
  if (!b) return { boot: false, fatal: document.getElementById('fatal-error')?.textContent, loading: document.getElementById('loading-status')?.textContent };
  const img = document.getElementById('loadout-img');
  return {
    boot: true, state: b.state, allSpawnsValid: b.world.spawnValid.every(Boolean), coverPoints: b.world.coverPoints.length,
    colliders: b.world.colliders.length, models: Object.keys(b.vm.models),
    render: { calls: b.renderer.info.render.calls, tris: b.renderer.info.render.triangles },
    img: { complete: img.complete, w: img.naturalWidth, h: img.naturalHeight },
  };
});
fs.writeFileSync('tools/shots/boot.log', JSON.stringify(info, null, 2) + '\n--- LOGS ---\n' + logs.join('\n'));
console.log(JSON.stringify(info));
console.log('LOGS:', logs.filter((l) => !l.includes('GPU stall') && !l.includes('[vite]')).join('\n') || '(none)');
await browser.close();
