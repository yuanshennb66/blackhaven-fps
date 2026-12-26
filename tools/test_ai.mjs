import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'tools/shots';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('pageerror', (e) => logs.push('PAGEERROR ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });

// ---------- 1) Bot 近景外观与名牌 ----------
await page.evaluate(() => window.__BH__.startMode('ffa'));
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.bots.length === 5, { timeout: 10000 });
await page.evaluate(() => {
  const g = window.__BH__.game;
  g.debugGod = true;
  g.player.pos.set(0, 0, 64); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = -0.02;
  g.player.spawnProtectUntil = g.matchElapsed + 60;
  const spots = [[-2.4, 57.5], [2.2, 57.0], [0, 53.5], [-5.5, 54.0], [5.5, 54.5]];
  g.bots.forEach((b, i) => {
    b.pos.set(spots[i][0], 0, spots[i][1]);
    b.yaw = Math.PI; b.desiredYaw = Math.PI; b.target = null; b.reactionTimer = 8; b.burstPause = 8; b.fireCooldown = 8;
    b.hp = [100, 68, 100, 35, 100][i]; b.spawnProtectUntil = 0;
    b.root.position.set(spots[i][0], 0, spots[i][1]); b.root.rotation.y = Math.PI;
  });
});
await page.waitForTimeout(700);
await page.screenshot({ path: `${outDir}/31_bots_closeup.png` });

// ---------- 2) FFA AI 30 秒固定步长模拟 ----------
const ffaSim = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  b.startMode('ffa');
  g.debugGod = true;
  const realHud = g.ui.updateHUD; g.ui.updateHUD = () => {};
  g.bots.forEach((bot) => { bot.updateNameplate = () => {}; });
  let botShots = 0;
  const origShot = g.fireBotShot.bind(g);
  g.fireBotShot = (bot, target) => { botShots++; return origShot(bot, target); };
  const startPos = g.bots.map((bot) => [bot.pos.x, bot.pos.z]);
  let respawns = 0;
  const origRespawn = g.respawnBot.bind(g);
  g.respawnBot = (bot) => { respawns++; return origRespawn(bot); };
  const t0 = performance.now();
  for (let i = 0; i < 1800; i++) { g._updatePlaying(1 / 60); g.effects.update(1 / 60); }
  const ms = performance.now() - t0;
  const bots = g.bots.map((bot, i) => ({ name: bot.name, kills: bot.kills, deaths: bot.deaths, alive: bot.alive, hp: bot.hp, moved: +Math.hypot(bot.pos.x - startPos[i][0], bot.pos.z - startPos[i][1]).toFixed(1), x: +bot.pos.x.toFixed(1), z: +bot.pos.z.toFixed(1) }));
  return { time: +g.matchElapsed.toFixed(1), botShots, respawns, bots, totalKills: g.bots.reduce((s, x) => s + x.kills, 0), ms: Math.round(ms), effectsTracersActive: g.effects.tracers.filter((t) => t.active).length };
});
console.log('FFA_SIM', JSON.stringify(ffaSim));

// ---------- 3) 团队 AI 25 秒模拟 ----------
const teamSim = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  b.startMode('team');
  g.debugGod = true;
  g.ui.updateHUD = () => {};
  g.bots.forEach((bot) => { bot.updateNameplate = () => {}; });
  let botShots = 0;
  const origShot = g.fireBotShot.bind(g);
  g.fireBotShot = (bot, target) => { botShots++; return origShot(bot, target); };
  let allyHitsOnPlayer = 0;
  for (let i = 0; i < 1500; i++) { g._updatePlaying(1 / 60); g.effects.update(1 / 60); }
  return {
    time: +g.matchElapsed.toFixed(1), botShots, alpha: g.teamScores.alpha, bravo: g.teamScores.bravo,
    bots: g.bots.map((x) => ({ name: x.name, team: x.team, kills: x.kills, deaths: x.deaths, alive: x.alive })),
  };
});
console.log('TEAM_SIM', JSON.stringify(teamSim));

// ---------- 4) Bot 主动射击玩家（固定步长） ----------
const hitSim = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  b.startMode('ffa');
  g.ui.updateHUD = () => {};
  g.bots.forEach((bot) => { bot.updateNameplate = () => {}; });
  g.debugGod = false;
  g.player.pos.set(0, 0, 60); g.player.feetY = 0; g.player.hp = 100; g.player.alive = true; g.player.spawnProtectUntil = 0; g.playerEntity.spawnProtectUntil = 0; g.playerEntity.hp = 100;
  const bot = g.bots[0];
  bot.pos.set(0, 0, 53); bot.yaw = Math.PI; bot.desiredYaw = Math.PI; bot.alive = true; bot.hp = 100; bot.spawnProtectUntil = 0; bot.target = g.playerEntity; bot.hasLOS = true; bot.losTimer = 5; bot.reactionTimer = 0; bot.fireCooldown = 0; bot.burstLeft = 5; bot.burstPause = 0;
  g.bots.slice(1).forEach((x, i) => { x.pos.set(-60 + i * 10, 0, -70); x.spawnProtectUntil = g.matchElapsed + 60; x.target = null; x.reactionTimer = 8; });
  let dmgEvents = 0, totalDmg = 0;
  const orig = g._applyPlayerDamage.bind(g);
  g._applyPlayerDamage = (dmg, atk, zone, hs) => { dmgEvents++; totalDmg += dmg; return orig(dmg, atk, zone, hs); };
  let tracersSeen = 0;
  for (let i = 0; i < 150; i++) {
    g._updatePlaying(1 / 60);
    g.effects.update(1 / 60);
    if (i === 20) tracersSeen = g.effects.tracers.filter((t) => t.active).length;
  }
  return { dmgEvents, totalDmg: +totalDmg.toFixed(1), hp: g.player.hp, alive: g.player.alive, tracersSeen, dmgDirNodes: document.querySelectorAll('#damage-dirs .dmg-dir').length, botKills: bot.kills, botShots: g.playerEntity.deaths };
});
console.log('HIT_SIM', JSON.stringify(hitSim));
console.log('LOGS', logs.join('\n') || '(none)');
fs.writeFileSync('tools/shots/ai_report.json', JSON.stringify({ ffaSim, teamSim, hitSim, logs }, null, 2));
await browser.close();
