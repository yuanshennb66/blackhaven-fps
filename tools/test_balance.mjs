import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
for (const mode of ['ffa', 'team']) {
  const res = await page.evaluate((m) => {
    const b = window.__BH__, g = b.game;
    b.startMode(m);
    g.debugGod = true;
    g.ui.updateHUD = () => {};
    g.bots.forEach((bot) => { bot.updateNameplate = () => {}; });
    let shots = 0; const orig = g.fireBotShot.bind(g); g.fireBotShot = (bot, t) => { shots++; return orig(bot, t); };
    const start = g.bots.map((x) => [x.pos.x, x.pos.z]);
    for (let i = 0; i < 7200; i++) { g._updatePlaying(1 / 60); if (g.state !== 'playing') break; }
    return {
      mode: m, time: +g.matchElapsed.toFixed(1), shots, alpha: g.teamScores.alpha, bravo: g.teamScores.bravo,
      bots: g.bots.map((x, i) => ({ name: x.name, team: x.team, kills: x.kills, deaths: x.deaths, alive: x.alive, moved: +Math.hypot(x.pos.x - start[i][0], x.pos.z - start[i][1]).toFixed(1), x: +x.pos.x.toFixed(1), z: +x.pos.z.toFixed(1) })),
    };
  }, mode);
  console.log(mode.toUpperCase(), JSON.stringify(res));
}
await browser.close();
