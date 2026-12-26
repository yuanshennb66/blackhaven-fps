import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'tools/shots';
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + detail : ''}`);
};

const browser = await chromium.launch({
  executablePath: EDGE, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!t.includes('GPU stall') && !t.includes('[vite]')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push(`[PAGEERROR] ${e.stack || e.message}`));
page.on('response', (r) => { if (r.status() >= 400) logs.push(`[HTTP ${r.status()}] ${r.url()}`); });

await page.goto(process.env.BH_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${outDir}/10_menu_final.png` });

// ================= 训练场 =================
await page.click('#mode-cards .mode-card[data-mode="training"]');
await page.click('#btn-deploy');
await page.waitForFunction(() => window.__BH__.state === 'playing' && !window.__BH__.vm.isSwitching, { timeout: 15000 });
await page.waitForTimeout(300);
let r = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  return { mode: g.modeId, targets: g.targets.length, weapon: g.weaponId, ammo: g.ammo.rifle.mag, touch: b.input.touchMode };
});
check('训练场启动', r.mode === 'training' && r.targets === 6 && r.weapon === 'rifle' && r.ammo === 30, JSON.stringify(r));

// 躯干命中
r = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  g.player.yaw = 0; g.player.pitch = Math.atan2(1.32 - 1.72, 11);
  g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
  g.tryFireGun();
  const t = g.targets[0];
  return { state: t.state, hits: g.training.hits, shots: g.training.shots, score: g.training.score, mag: g.ammo.rifle.mag, hitmarker: document.getElementById('hitmarker').className, floats: document.querySelectorAll('.float-text').length };
});
await page.waitForTimeout(60);
await page.screenshot({ path: `${outDir}/11_training_hit_body.png` });
check('训练场躯干命中计分', r.state === 'down' && r.hits === 1 && r.shots === 1 && r.score === 50 && r.mag === 29, JSON.stringify(r));

// 等待靶标复位
await page.waitForFunction(() => window.__BH__.game.targets[0].hittable, { timeout: 8000 });

// 爆头命中 + 震屏
r = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  g.player.yaw = 0; g.player.pitch = Math.atan2(1.72 - 1.72, 11);
  g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
  const before = g.training.score;
  g.tryFireGun();
  return { scoreDelta: g.training.score - before, headshots: g.training.headshots, shakeAmp: g.shake.amp, shakeTime: g.shake.time, hitmarker: document.getElementById('hitmarker').className, combo: g.training.combo, state: g.targets[0].state };
});
await page.waitForTimeout(40);
await page.screenshot({ path: `${outDir}/12_training_headshot.png` });
check('训练场爆头计分与震屏', r.headshots === 1 && r.shakeAmp > 0.03 && r.hitmarker.includes('head') && r.scoreDelta >= 100, JSON.stringify(r));

// 移动靶
await page.waitForFunction(() => window.__BH__.game.targets[1].hittable, { timeout: 8000 });
r = await page.evaluate(() => {
  const b = window.__BH__, g = b.game;
  const t = g.targets[1];
  const camY = g.player.feetY + 1.72;
  const dx = t.x - 0, dz = t.z - 71.5, dy = 1.32 - camY;
  g.player.yaw = Math.atan2(-dx, -dz);
  g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
  const before = g.training.hits;
  g.tryFireGun();
  return { hit: g.training.hits - before, state: t.state, score: g.training.score };
});
check('训练场移动靶命中', r.hit === 1 && r.state === 'down', JSON.stringify(r));

// 换弹动画截图 + 完成
await page.evaluate(() => { const g = window.__BH__.game; g.vm.adsT = 0; g.ammo.rifle.mag = 5; g.startReload(); });
await page.waitForFunction(() => { const v = window.__BH__.vm; return v.isReloading && v.reloadProgress > 0.42 && v.reloadProgress < 0.62; }, { timeout: 8000 });
await page.screenshot({ path: `${outDir}/13_training_reload.png` });
await page.waitForFunction(() => !window.__BH__.vm.isReloading, { timeout: 12000 });
r = await page.evaluate(() => { const g = window.__BH__.game; return { mag: g.ammo.rifle.mag, reserve: g.ammo.rifle.reserve, training: g.modeId }; });
check('训练场换弹（无限备弹）', r.mag === 30, JSON.stringify(r));

// 近战切刀并攻击近距离靶
await page.evaluate(() => window.__BH__.game.requestSwitch('knife'));
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'knife'; }, { timeout: 8000 });
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}/14_knife_hip.png` });
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  // 将最近的靶标 t1 临时拉近到玩家面前 2m（仅测试近战判定），用后恢复
  const t = g.targets[0];
  const origX = t.baseX, origZ = t.z;
  t.x = 0; t.z = 69.5; t.group.position.set(0, 0, 69.5); t._syncHitZones();
  g.player.pos.set(0, 0, 71.5); g.player.yaw = 0; g.player.pitch = Math.atan2(1.32 - 1.72, 2.0);
  g.fireCooldown = 0; g.vm.adsT = 0;
  const before = g.training.score;
  g.tryKnife();
  const res = { delta: g.training.score - before, state: t.state, weapon: g.weaponId };
  t.z = origZ; t.x = origX; t.group.position.set(origX, 0, origZ); t._syncHitZones();
  return res;
});
await page.waitForTimeout(80);
await page.screenshot({ path: `${outDir}/15_knife_swing.png` });
check('切刀与近战命中靶标', r.weapon === 'knife' && r.delta > 0 && r.state === 'down', JSON.stringify(r));

// 键盘快捷切枪（Digit1 主武器 / Digit2 副武器 / Q 快切 / V 切刀）
await page.keyboard.press('Digit1');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'rifle'; }, { timeout: 8000 });
await page.keyboard.press('Digit2');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'pistol'; }, { timeout: 8000 });
await page.keyboard.press('KeyQ');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'rifle'; }, { timeout: 8000 });
await page.keyboard.press('KeyV');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'knife'; }, { timeout: 8000 });
await page.keyboard.press('KeyV');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'rifle'; }, { timeout: 8000 });
r = await page.evaluate(() => ({ weapon: window.__BH__.game.weaponId, vm: window.__BH__.vm.currentId }));
check('键盘切枪 / Q 快切 / V 切刀往返', r.weapon === 'rifle' && r.vm === 'rifle', JSON.stringify(r));

// 暂停 → 结束训练报告
await page.evaluate(() => window.__BH__.game.pause());
await page.waitForFunction(() => window.__BH__.state === 'paused', { timeout: 5000 });
await page.waitForTimeout(250);
await page.screenshot({ path: `${outDir}/16_pause_training.png` });
await page.click('#btn-end-training');
await page.waitForFunction(() => window.__BH__.state === 'ended', { timeout: 5000 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/17_results_training.png` });
r = await page.evaluate(() => ({ title: document.querySelector('#results-content .rs-title-big')?.textContent, grade: document.querySelector('#results-content .rs-note b')?.textContent, stats: Array.from(document.querySelectorAll('#results-content .rs-stat b')).map((e) => e.textContent) }));
check('训练报告结算', r.title === '训练报告' && r.stats.length === 6, JSON.stringify(r));

// ================= 大乱斗 =================
await page.evaluate(() => window.__BH__.startMode('ffa'));
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.bots.length === 5, { timeout: 10000 });
await page.waitForTimeout(300);
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  return { bots: g.bots.map((b) => ({ name: b.name, team: b.team, alive: b.alive, hp: b.hp })), playerTeam: g.playerEntity.team, timeLeft: +g.timeLeft.toFixed(1) };
});
check('大乱斗启动（5 Bot + 玩家，5 分钟）', r.bots.length === 5 && r.bots.every((b) => b.alive) && r.playerTeam === 'ffa' && r.timeLeft > 295 && r.timeLeft <= 300, JSON.stringify(r));
await page.screenshot({ path: `${outDir}/18_ffa_start.png` });

// 移动测试：先传送到训练通道（空旷）再按 W 前进
await page.evaluate(() => {
  const g = window.__BH__.game;
  g.debugGod = true;
  g.player.pos.set(0, 0, 74); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = 0; g.player.vx = 0; g.player.vz = 0;
  g.player.spawnProtectUntil = g.matchElapsed + 30;
  g.bots.forEach((b, i) => { b.pos.set(-60 + i * 8, 0, -70); b.spawnProtectUntil = g.matchElapsed + 30; });
});
await page.waitForTimeout(100);
// 通过键盘事件确认输入链路，再用固定步长验证移动/跳跃/爬坡，避免无头软件渲染低帧率干扰
await page.keyboard.down('KeyW');
const keyDown = await page.evaluate(() => window.__BH__.input.isDown('KeyW'));
await page.keyboard.up('KeyW');
r = await page.evaluate(() => {
  const b = window.__BH__, g = b.game, p = g.player;
  const z0 = p.pos.z, x0 = p.pos.x;
  b.input.keys.add('KeyW');
  for (let i = 0; i < 60; i++) g._updateMovement(1 / 60);
  b.input.keys.delete('KeyW');
  const afterMove = { z: +p.pos.z.toFixed(2), x: +p.pos.x.toFixed(2), dist: +(z0 - p.pos.z).toFixed(2), keyDown: true };
  g._jumpRequested = true;
  for (let i = 0; i < 12; i++) g._updateMovement(1 / 60);
  const jump = { feetY: +p.feetY.toFixed(2), grounded: p.grounded };
  for (let i = 0; i < 90; i++) g._updateMovement(1 / 60);
  const landed = { feetY: +p.feetY.toFixed(2), grounded: p.grounded };
  return { afterMove, jump, landed };
});
check('WASD 移动', keyDown && r.afterMove.dist > 3.5, `keyDown=${keyDown} dist=${r.afterMove.dist}m`);
check('空格跳跃与落地', r.jump.feetY > 0.3 && !r.jump.grounded && r.landed.grounded && r.landed.feetY === 0, JSON.stringify({ jump: r.jump, landed: r.landed }));

// 坡道爬升到中央平台（固定步长）
r = await page.evaluate(() => {
  const b = window.__BH__, g = b.game, p = g.player;
  p.pos.set(0, 0, 15.6); p.feetY = 0; p.yaw = 0; p.pitch = 0; p.vx = 0; p.vz = 0; p.crouch = false; p.grounded = true;
  b.input.keys.add('KeyW'); b.input.keys.add('ShiftLeft');
  let maxFeet = 0, wasSprinting = false;
  for (let i = 0; i < 180; i++) { g._updateMovement(1 / 60); if (p.feetY > maxFeet) maxFeet = p.feetY; if (g.sprinting) wasSprinting = true; }
  b.input.keys.delete('KeyW'); b.input.keys.delete('ShiftLeft');
  g._updateCamera(1 / 60, false);
  return { x: +p.pos.x.toFixed(2), z: +p.pos.z.toFixed(2), feetY: +p.feetY.toFixed(2), maxFeet: +maxFeet.toFixed(2), grounded: p.grounded, sprint: wasSprinting };
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/19_platform_view.png` });
check('坡道爬升与中央平台支撑', r.feetY >= 2.95 && r.maxFeet >= 2.95 && r.sprint, JSON.stringify(r));

// 实战射击：把 Bot 放到正前方 8m，测试躯干伤害/击杀/播报
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  const bot = g.bots[0];
  g.bots.slice(1).forEach((b, i) => { b.pos.set(-65 + i * 12, 0, -72); b.spawnProtectUntil = g.matchElapsed + 120; });
  g.player.pos.set(0, 0, 60); g.player.feetY = 0; g.player.yaw = 0; g.player.vx = 0; g.player.vz = 0;
  g.player.spawnProtectUntil = 0;
  bot.pos.set(0, 0, 52); bot.yaw = 0; bot.alive = true; bot.hp = 100; bot.spawnProtectUntil = 0; bot.deathT = 0; bot.respawnAt = 0;
  const shots = [];
  for (let i = 0; i < 5 && bot.alive; i++) {
    g.player.pitch = Math.atan2(1.34 - 1.72, 8);
    g.recoilPitch = 0; g.recoilYaw = 0;
    g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
    g.tryFireGun();
    shots.push({ hp: bot.hp, alive: bot.alive });
  }
  return { shots, kills: g.playerEntity.kills, hits: g.playerEntity.hits, killfeed: document.querySelectorAll('#killfeed .kf-row').length, toast: document.getElementById('kt-title')?.textContent, ammo: g.ammo.rifle.mag, reserve: g.ammo.rifle.reserve };
});
await page.waitForTimeout(120);
await page.screenshot({ path: `${outDir}/20_ffa_kill.png` });
check('命中躯干造成伤害', r.shots.length >= 2 && r.shots[0].hp === 73, JSON.stringify(r.shots));
check('击杀 Bot 计入击杀数与播报', r.kills === 1 && r.hits >= 4 && r.killfeed >= 1, JSON.stringify({ kills: r.kills, hits: r.hits, killfeed: r.killfeed, toast: r.toast, shots: r.shots }));

// Bot 无限复活
await page.waitForFunction(() => { const g = window.__BH__.game; return g.bots[0].alive && g.bots[0].respawnAt === 0; }, { timeout: 20000 });
r = await page.evaluate(() => { const b = window.__BH__.game.bots[0]; return { alive: b.alive, hp: b.hp, protect: b.spawnProtectUntil > window.__BH__.game.matchElapsed }; });
check('Bot 无限复活', r.alive && r.hp === 100, JSON.stringify(r));

// 爆头伤害与震屏（新 Bot）
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  const bot = g.bots[1];
  bot.pos.set(0, 0, 52); bot.yaw = 0; bot.alive = true; bot.hp = 100; bot.spawnProtectUntil = 0; bot.deathT = 0;
  g.player.pos.set(0, 0, 60); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = Math.atan2(1.68 - 1.72, 8);
  g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
  g.shake.amp = 0; g.shake.time = 0;
  g.tryFireGun();
  return { hp: bot.hp, shakeAmp: g.shake.amp, shakeTime: g.shake.time, hitmarker: document.getElementById('hitmarker').className, floats: Array.from(document.querySelectorAll('.float-text')).map((e) => e.textContent) };
});
await page.waitForTimeout(40);
await page.screenshot({ path: `${outDir}/21_ffa_headshot.png` });
check('爆头高伤害与震屏反馈', r.hp <= 34 && r.shakeAmp > 0.045 && r.shakeTime > 0.2 && r.hitmarker.includes('head'), JSON.stringify(r));

// 玩家受伤 / 阵亡 / 无限复活
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  g.debugGod = false; g.player.spawnProtectUntil = 0;
  const bot = g.bots[2];
  g._applyPlayerDamage(60, bot, 'chest', false);
  const mid = { hp: g.player.hp, alive: g.player.alive };
  g._applyPlayerDamage(60, bot, 'head', true);
  const dead = { hp: g.player.hp, alive: g.player.alive, overlay: !document.getElementById('respawn-overlay').classList.contains('hidden'), deaths: g.playerEntity.deaths, respawnIn: +(g.player.respawnAt - g.matchElapsed).toFixed(1) };
  return { mid, dead };
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}/22_ffa_death.png` });
check('玩家受伤与阵亡', r.mid.hp === 40 && r.mid.alive === true && r.dead.alive === false && r.dead.overlay === true, JSON.stringify(r));
await page.waitForFunction(() => { const g = window.__BH__.game; return g.player.alive && g.state === 'playing'; }, { timeout: 12000 });
r = await page.evaluate(() => { const g = window.__BH__.game; return { hp: g.player.hp, ammo: g.ammo.rifle.mag, protect: g.player.spawnProtectUntil > g.matchElapsed, overlayHidden: document.getElementById('respawn-overlay').classList.contains('hidden') }; });
check('无限复活与满状态重生', r.hp === 100 && r.ammo === 30 && r.protect && r.overlayHidden, JSON.stringify(r));

// 暂停 / 恢复
await page.evaluate(() => window.__BH__.game.pause());
await page.waitForFunction(() => window.__BH__.state === 'paused', { timeout: 5000 });
await page.waitForTimeout(250);
await page.screenshot({ path: `${outDir}/23_pause_ffa.png` });
await page.click('#pause [data-action="resume"]');
await page.waitForFunction(() => window.__BH__.state === 'playing', { timeout: 5000 });
check('暂停与恢复', true);

// 计分板（Tab 按住）
await page.keyboard.down('Tab');
await page.waitForTimeout(350);
r = await page.evaluate(() => ({ open: window.__BH__.game.scoreboardOpen, visible: !document.getElementById('scoreboard').classList.contains('hidden'), rows: document.querySelectorAll('#scoreboard .sb-table tbody tr').length }));
await page.screenshot({ path: `${outDir}/24_scoreboard.png` });
await page.keyboard.up('Tab');
check('Tab 战绩面板', r.open && r.visible && r.rows === 6, JSON.stringify(r));

// 快进到结束 → 结算
await page.evaluate(() => { const g = window.__BH__.game; g.debugGod = true; g.matchElapsed = g.mode.duration - 0.4; });
await page.waitForFunction(() => window.__BH__.state === 'ended', { timeout: 8000 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/25_results_ffa.png` });
r = await page.evaluate(() => ({ title: document.querySelector('#results-content .rs-title-big')?.textContent, rows: document.querySelectorAll('#results-content .rs-table tbody tr').length, stats: Array.from(document.querySelectorAll('#results-content .rs-stat b')).map((e) => e.textContent) }));
check('大乱斗 5 分钟结算', ['胜利', '并列第一', '第 2 名', '第 3 名', '第 4 名', '第 5 名', '第 6 名'].includes(r.title) && r.rows === 6, JSON.stringify(r));

// ================= 团队对抗 =================
await page.evaluate(() => window.__BH__.startMode('team'));
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.bots.length === 5, { timeout: 10000 });
await page.waitForTimeout(400);
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  const alpha = g.bots.filter((b) => b.team === 'alpha');
  const bravo = g.bots.filter((b) => b.team === 'bravo');
  const allyTargets = g.getEnemiesFor(alpha[0]).map((e) => e.name);
  const enemyTargets = g.getEnemiesFor(bravo[0]).map((e) => e.name);
  return { alpha: alpha.length, bravo: bravo.length, playerTeam: g.playerEntity.team, allyTargets, enemyTargets };
});
check('团队对抗 3V3 阵营配置', r.alpha === 2 && r.bravo === 3 && r.playerTeam === 'alpha' && !r.allyTargets.includes('你') && r.enemyTargets.includes('你'), JSON.stringify(r));
await page.screenshot({ path: `${outDir}/26_team_start.png` });
r = await page.evaluate(() => {
  const g = window.__BH__.game;
  g.debugGod = true;
  const enemy = g.bots.find((b) => b.team === 'bravo');
  enemy.pos.set(0, 0, 52); enemy.yaw = 0; enemy.alive = true; enemy.hp = 100; enemy.spawnProtectUntil = 0;
  g.player.pos.set(0, 0, 60); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = Math.atan2(1.34 - 1.72, 8);
  g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
  g._applyBotDamage(enemy, 999, 'chest', 'rifle', { x: 0, y: 1.3, z: 52 }, { x: 0, y: 0, z: -1 }, {});
  return { alphaScore: g.teamScores.alpha, bravoScore: g.teamScores.bravo, kills: g.playerEntity.kills, feed: document.querySelectorAll('#killfeed .kf-row').length };
});
check('团队击杀计分', r.alphaScore === 1 && r.bravoScore === 0 && r.kills === 1, JSON.stringify(r));
await page.evaluate(() => { const g = window.__BH__.game; g.matchElapsed = g.mode.duration - 0.4; });
await page.waitForFunction(() => window.__BH__.state === 'ended', { timeout: 8000 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/27_results_team.png` });
r = await page.evaluate(() => ({ title: document.querySelector('#results-content .rs-title-big')?.textContent, cols: document.querySelectorAll('#results-content .team-result-col').length, alpha: document.querySelector('#results-content .team-result-col.alpha .trc-head span')?.textContent, bravo: document.querySelector('#results-content .team-result-col.bravo .trc-head span')?.textContent }));
check('团队对抗结算', r.title === '胜利' && r.cols === 2 && r.alpha === '1' && r.bravo === '0', JSON.stringify(r));

// ================= 返回大厅 / 设置 =================
await page.click('#results-content [data-action="menu"]');
await page.waitForFunction(() => window.__BH__.state === 'menu', { timeout: 5000 });
await page.click('#btn-open-settings');
await page.waitForTimeout(250);
r = await page.evaluate(() => ({ modal: !document.getElementById('settings-modal').classList.contains('hidden') }));
await page.screenshot({ path: `${outDir}/28_settings.png` });
await page.click('[data-close="settings"].icon-btn');
check('返回大厅与设置弹窗', r.modal === true, JSON.stringify(r));

console.log('\n=== SUMMARY ===');
const fails = results.filter((x) => !x.ok);
console.log(`PASS ${results.length - fails.length}/${results.length}`);
if (fails.length) console.log('FAILS:', JSON.stringify(fails, null, 2));
console.log('CONSOLE LOGS:', logs.join('\n') || '(none)');
fs.writeFileSync('tools/shots/gameplay_report.json', JSON.stringify({ results, logs }, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
