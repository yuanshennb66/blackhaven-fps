import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
await page.evaluate(() => window.__BH__.startMode('ffa'));
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.bots.length === 5, { timeout: 10000 });
await page.evaluate(() => {
  const g = window.__BH__.game;
  g.debugGod = true;
  g.player.pos.set(0, 0, 74); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = 0; g.player.vx = 0; g.player.vz = 0;
  g.player.spawnProtectUntil = g.matchElapsed + 60;
  g.bots.forEach((b, i) => { b.pos.set(-60 + i * 8, 0, -70); b.spawnProtectUntil = g.matchElapsed + 60; });
});
await page.waitForTimeout(100);
await page.keyboard.down('KeyW');
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(180);
  const s = await page.evaluate(() => {
    const b = window.__BH__, g = b.game, p = g.player;
    return { keys: [...b.input.keys], down: b.input.isDown('KeyW'), z: +p.pos.z.toFixed(2), x: +p.pos.x.toFixed(2), vz: +p.vz.toFixed(2), yaw: +p.yaw.toFixed(2), speed: +g.speedNorm.toFixed(2), state: g.state, alive: p.alive, fps: +g.fps.toFixed(1), foot: +p.pos.z.toFixed(2), crouch: p.crouch, sprint: g.sprinting };
  });
  console.log(i, JSON.stringify(s));
}
await page.keyboard.up('KeyW');
console.log('LOGS', logs.join('\n'));
await browser.close();
