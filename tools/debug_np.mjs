import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
await page.evaluate(() => window.__BH__.startMode('ffa'));
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.bots.length === 5, { timeout: 10000 });
await page.evaluate(() => {
  const g = window.__BH__.game;
  g.debugGod = true; g.player.pos.set(0, 0, 64); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = -0.02; g.player.spawnProtectUntil = g.matchElapsed + 60;
  const spots = [[-2.4, 57.5], [2.2, 57.0], [0, 53.5], [-5.5, 54.0], [5.5, 54.5]];
  g.bots.forEach((b, i) => { b.pos.set(spots[i][0], 0, spots[i][1]); b.yaw = Math.PI; b.desiredYaw = Math.PI; b.target = null; b.reactionTimer = 8; b.burstPause = 8; b.fireCooldown = 8; b.hp = [100, 68, 100, 35, 100][i]; b.spawnProtectUntil = 0; b.root.position.set(spots[i][0], 0, spots[i][1]); b.root.rotation.y = Math.PI; });
});
await page.waitForTimeout(800);
const info = await page.evaluate(() => {
  const g = window.__BH__.game, cam = window.__BH__.camera;
  return { cam: cam.position.toArray().map((v) => +v.toFixed(2)), yaw: +g.player.yaw.toFixed(2), bots: g.bots.map((b) => {
    const head = { x: b.pos.x, y: 2.06, z: b.pos.z };
    const el = b.nameplate; const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const los = g.world.lineBlocked(cam.position.x, cam.position.y - 0.15, cam.position.z, head.x, head.y - 0.15, head.z);
    return { name: b.name, pos: [+b.pos.x.toFixed(1), +b.pos.z.toFixed(1)], yaw: +b.yaw.toFixed(2), npVisible: b.npVisible, vis: b.visibleToPlayer, losBlocked: los, display: cs.display, transform: el.style.transform, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
  }) };
});
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: 'tools/shots/32_np_debug.png' });
await browser.close();
