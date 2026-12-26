// 一打一模式 + 主菜单键位调整入口 + 手机触屏可玩性 回归测试
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.BH_URL || 'http://127.0.0.1:8080/';
const SHOTS = 'tools/shots';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });

// ================= 桌面端：一打一模式 + 键位调整入口 =================
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 30000 });
await page.waitForTimeout(500);

const menu = await page.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('#mode-cards .mode-card')).map((c) => c.dataset.mode);
  return { cards, hasKeybindBtn: !!document.getElementById('btn-open-keybinds') };
});
check('主菜单新增「一打一」模式卡片（共 5 个模式）', menu.cards.join(',') === 'ffa,team,duel,attack,training', menu.cards.join(','));
check('主菜单右上角新增「键位调整」直达按钮', menu.hasKeybindBtn);

// 点击一打一卡片 → 描述与部署按钮文案
await page.click('#mode-cards .mode-card[data-mode="duel"]');
await page.waitForTimeout(200);
const sel = await page.evaluate(() => ({
  active: document.querySelector('#mode-cards .mode-card.active')?.dataset.mode,
  desc: document.getElementById('mode-desc')?.textContent,
  rules: document.querySelectorAll('#mode-rules li').length,
  deploy: document.querySelector('#btn-deploy .deploy-main')?.textContent,
  sub: document.querySelector('#btn-deploy .deploy-sub')?.textContent,
}));
check('选择一打一：显示专属说明 / 4 条规则 / 开始单挑按钮', sel.active === 'duel' && /1V1/.test(sel.desc) && sel.rules === 4 && sel.deploy === '开始单挑' && /1V1 DUEL/.test(sel.sub), JSON.stringify({ deploy: sel.deploy, sub: sel.sub }));
await page.waitForTimeout(150);
await page.screenshot({ path: `${SHOTS}/96_menu_duel.png` });

// 开始一打一
await page.click('#btn-deploy');
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', { timeout: 15000 });
await page.waitForTimeout(500);
const duel0 = await page.evaluate(() => {
  const b = window.__BH__;
  const g = b.game;
  const rival = g.bots[0];
  const w = b.world;
  return {
    mode: g.modeId, bots: g.bots.length, team: rival?.team, name: rival?.name, alive: rival?.alive,
    target: g.duelTarget, timeLeft: +g.timeLeft.toFixed(1), weapon: g.weaponId,
    panel: document.getElementById('score-panel')?.textContent || '',
    objective: document.getElementById('hud-objective')?.textContent,
    map: w.mapId, half: w.half, minimapHalf: b.ui.minimapHalf,
    spawns: w.spawnPoints.length, spawnsValid: w.spawnValid.every(Boolean),
    cover: w.coverPoints.length,
    dist: +Math.hypot(rival.pos.x - g.player.pos.x, rival.pos.z - g.player.pos.z).toFixed(1),
    pathLen: w.findPath(g.player.pos.x, g.player.pos.z, rival.pos.x, rival.pos.z).length,
    portHidden: !b.worlds.port.group.visible, dustHidden: !b.worlds.dust.group.visible, duelVisible: b.worlds.duel.group.visible,
    pz: +g.player.pos.z.toFixed(1), bz: +rival.pos.z.toFixed(1),
  };
});
check('一打一开局：仅 1 名 AI 对手（Viper）+ 5 分钟 + 目标 8 杀', duel0.mode === 'duel' && duel0.bots === 1 && duel0.team === 'ffa' && duel0.name === 'Viper' && duel0.alive && duel0.target === 8 && duel0.timeLeft > 290 && duel0.map === 'duel', JSON.stringify({ bots: duel0.bots, target: duel0.target, timeLeft: duel0.timeLeft, map: duel0.map }));
check('一打一使用专属小地图（48m×48m 竞技场，小地图同步缩放）', duel0.half === 24 && duel0.minimapHalf === 24 && duel0.duelVisible && duel0.portHidden && duel0.dustHidden, JSON.stringify({ half: duel0.half, minimapHalf: duel0.minimapHalf }));
check('一打一出生点南北对称（玩家南侧 / 对手北侧）+ 6 个出生点全部有效 + 掩体点与寻路可用', duel0.pz > 15 && duel0.bz < -15 && duel0.dist > 32 && duel0.dist < 42 && duel0.spawns === 6 && duel0.spawnsValid && duel0.cover >= 20 && duel0.pathLen > 0, JSON.stringify({ dist: duel0.dist, spawns: duel0.spawns, cover: duel0.cover, pathLen: duel0.pathLen, pz: duel0.pz, bz: duel0.bz }));
check('一打一 HUD：计分板显示 1V1 单挑与目标，顶部目标为「先取 8 杀获胜」', /一打一/.test(duel0.panel) && /先取 8 杀/.test(duel0.panel) && duel0.objective === '先取 8 杀获胜', JSON.stringify({ objective: duel0.objective }));
await page.waitForTimeout(250);
await page.screenshot({ path: `${SHOTS}/97_duel_hud.png` });

// 击杀对手 → 计分 + 无限复活
const kill1 = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.debugGod = true;
  const rival = g.bots[0];
  rival.spawnProtectUntil = 0; rival.hp = 100; rival.alive = true;
  g._applyBotDamage(rival, 999, 'chest', 'rifle', { x: rival.pos.x, y: 1.3, z: rival.pos.z }, { x: 0, y: 0, z: -1 }, {});
  await wait(120);
  const afterKill = { kills: g.playerEntity.kills, alive: rival.alive, feed: document.querySelectorAll('#killfeed .kf-row').length };
  await wait(2700);
  const afterRespawn = { alive: rival.alive, hp: rival.hp, respawnAt: rival.respawnAt > 0 };
  return { afterKill, afterRespawn, panel: document.getElementById('score-panel')?.textContent || '' };
});
check('击杀 AI 对手计入击杀数并播报，对手 2.2 秒后无限复活', kill1.afterKill.kills === 1 && kill1.afterKill.alive === false && kill1.afterKill.feed >= 1 && kill1.afterRespawn.alive && kill1.afterRespawn.hp === 100, JSON.stringify(kill1.afterKill));
check('计分板实时更新为 1 : 0', /1\s*VS\s*0|GHOST-01（你）\s*1/.test(kill1.panel.replace(/\s+/g, ' ')), kill1.panel.replace(/\s+/g, ' ').slice(0, 80));

// 先取 8 杀立即结束 → 结算面板
const finish = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.playerEntity.kills = 7;
  const rival = g.bots[0];
  rival.alive = true; rival.hp = 100; rival.spawnProtectUntil = 0;
  g._applyBotDamage(rival, 999, 'head', 'ak47', { x: rival.pos.x, y: 1.6, z: rival.pos.z }, { x: 0, y: 0, z: -1 }, {});
  await wait(350);
  const res = { state: g.state, kills: g.playerEntity.kills, visible: !document.getElementById('results')?.classList.contains('hidden'), title: document.querySelector('#results-content .rs-title-big')?.textContent, chip: document.querySelector('#results-content .rs-mode-chip')?.textContent, rows: document.querySelectorAll('#results-content .rs-table tbody tr').length, sub: document.querySelector('#results-content .rs-subtitle')?.textContent, note: document.querySelector('#results-content .rs-note')?.textContent };
  return res;
});
check('先取 8 杀立即获胜并弹出结算（胜利 · 一打一 · 2 人战绩表）', finish.state === 'ended' && finish.kills === 8 && finish.visible && finish.title === '胜利' && /一打一/.test(finish.chip || '') && finish.rows === 2 && /8 : 0|8 : /.test(finish.sub || ''), JSON.stringify({ state: finish.state, title: finish.title, rows: finish.rows, sub: finish.sub }));
await page.waitForTimeout(250);
await page.screenshot({ path: `${SHOTS}/98_duel_results.png` });

// 返回大厅 → 点击「键位调整」按钮 → 设置弹窗打开并定位到键位区
await page.click('#results-content [data-action="menu"]');
await page.waitForFunction(() => window.__BH__.state === 'menu', { timeout: 8000 });
await page.waitForTimeout(400);
await page.click('#btn-open-keybinds');
await page.waitForTimeout(450);
const kb = await page.evaluate(async () => {
  const b = window.__BH__;
  const modal = document.getElementById('settings-modal');
  const sec = modal.querySelector('.kb-section');
  const mr = modal.querySelector('.modal-panel')?.getBoundingClientRect();
  const sr = sec?.getBoundingClientRect();
  const rows = modal.querySelectorAll('#keybind-list .kb-btn').length;
  // 尝试重绑定「打开商店」为 N
  const btn = modal.querySelector('#keybind-list .kb-btn[data-action="shop"]');
  btn.click();
  await new Promise((r) => setTimeout(r, 120));
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', bubbles: true }));
  await new Promise((r) => setTimeout(r, 220));
  const rebound = b.settings.keybinds.shop;
  document.getElementById('btn-reset-keys').click();
  await new Promise((r) => setTimeout(r, 200));
  const reset = b.settings.keybinds.shop;
  return { open: !modal.classList.contains('hidden'), rows, rebound, reset, scrolledToKb: !!(mr && sr && sr.top <= mr.bottom && sr.bottom >= mr.top) };
});
check('主菜单「键位调整」直达：打开设置并滚动到键位区（20 个动作）', kb.open && kb.rows === 20 && kb.scrolledToKb, JSON.stringify(kb));
check('键位调整可用：商店键 B → N 生效，恢复默认后回到 B', kb.rebound === 'KeyN' && kb.reset === 'KeyB', JSON.stringify({ rebound: kb.rebound, reset: kb.reset }));
await page.evaluate(() => window.__BH__.ui.closeAllModals());
check('桌面端全程无控制台错误', errs.length === 0, errs.slice(0, 2).join(' | '));
await page.close();

// ================= 手机端：触屏识别 / 一打一可玩 / 触控键完整 / 键位调整可达 =================
const ctx2 = await browser.newContext({
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
});
const m = await ctx2.newPage();
const merrs = [];
m.on('pageerror', (e) => merrs.push(e.message));
await m.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await m.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 30000 });
await m.waitForTimeout(700);
const mob0 = await m.evaluate(() => {
  const vis = (id) => { const el = document.getElementById(id); if (!el) return false; const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && r.width > 0 && r.height > 0; };
  return {
    touch: window.__BH__.input.touchMode, bodyTouch: document.body.classList.contains('touch-mode'),
    cards: Array.from(document.querySelectorAll('#mode-cards .mode-card')).map((c) => c.dataset.mode),
    keybindBtn: vis('btn-open-keybinds'), deployBtn: vis('btn-deploy'),
  };
});
check('手机端自动进入触控模式，主菜单 5 个模式与「键位调整」按钮均可见', mob0.touch && mob0.bodyTouch && mob0.cards.length === 5 && mob0.keybindBtn && mob0.deployBtn, JSON.stringify({ touch: mob0.touch, cards: mob0.cards.length }));

// 手机点击一打一 → 部署
await m.locator('#mode-cards .mode-card[data-mode="duel"]').tap();
await m.waitForTimeout(250);
await m.locator('#btn-deploy').tap();
await m.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', { timeout: 15000 });
await m.waitForTimeout(600);
const mob1 = await m.evaluate(() => {
  const vis = (id) => { const el = document.getElementById(id); if (!el) return false; const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && r.width > 0 && r.height > 0; };
  const g = window.__BH__.game;
  return {
    mode: g.modeId, bots: g.bots.length,
    fire: vis('btn-fire'), ads: vis('btn-ads'), jump: vis('btn-jump'), crouch: vis('btn-crouch'), reload: vis('btn-reload'), inspect: vis('btn-inspect'), knife: vis('btn-knife'), throwBtn: vis('btn-throw'), shopBtn: vis('btn-shop'), pause: vis('btn-pause'), score: vis('btn-score'),
    joystick: vis('joystick'), weaponBar: vis('mobile-weapon-bar'),
    weaponBtns: Array.from(document.querySelectorAll('#mobile-weapon-bar button')).map((b) => b.dataset.slot),
    desktopHintsHidden: getComputedStyle(document.getElementById('key-hints')).display === 'none',
  };
});
check('手机端可开始一打一并显示完整触控按键（开火/瞄准/跳/蹲/换弹/检视/切刀/投掷/商店/暂停/战绩/摇杆）',
  mob1.mode === 'duel' && mob1.bots === 1 && mob1.fire && mob1.ads && mob1.jump && mob1.crouch && mob1.reload && mob1.inspect && mob1.knife && mob1.throwBtn && mob1.shopBtn && mob1.pause && mob1.score && mob1.joystick, JSON.stringify({ mode: mob1.mode, bots: mob1.bots }));
check('手机端武器栏为 3 个携带槽位（主武器/副武器/近战）且桌面键位提示隐藏', mob1.weaponBtns.join(',') === 'primary,secondary,melee' && mob1.weaponBar && mob1.desktopHintsHidden, mob1.weaponBtns.join(','));

// 手机触屏：开火 + 商店（免费购买）+ 投掷 + 暂停进设置键位
const mob2 = await m.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tap = (id, pid) => {
    const el = document.getElementById(id);
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 0 }));
  };
  const shots0 = g.playerEntity.shots;
  tap('btn-fire', 301);
  await wait(260);
  const shots = g.playerEntity.shots - shots0;
  // 投掷按钮
  const nadeBefore = { ...g.throwables };
  tap('btn-throw', 302);
  await wait(200);
  const nadeAfter = { ...g.throwables };
  // 商店按钮（训练/非攻防模式免费）
  tap('btn-shop', 303);
  await wait(350);
  const shopOpen = g.state === 'shop' && !document.getElementById('shop-modal').classList.contains('hidden');
  const buyBtn = document.querySelector('#shop-body .shop-item[data-kind="weapon"][data-id="awp"]');
  let bought = null;
  if (buyBtn) { buyBtn.click(); await wait(200); bought = g.loadout.primary; }
  const closeBtn = document.querySelector('#shop-modal [data-close="shop"].btn-primary');
  if (closeBtn) closeBtn.click();
  await wait(300);
  return { shots, nadeBefore, nadeAfter, shopOpen, bought, stateAfterClose: g.state };
});
check('手机端触屏开火 / 投掷 / 打开商店并免费领取 AWP / 关闭返回战斗', mob2.shots > 0 && mob2.nadeAfter.he === (mob2.nadeBefore.he || 0) - 1 && mob2.shopOpen && mob2.bought === 'awp' && mob2.stateAfterClose === 'playing', JSON.stringify({ shots: mob2.shots, he: `${mob2.nadeBefore.he}->${mob2.nadeAfter.he}`, shop: mob2.shopOpen, bought: mob2.bought }));

// 手机端暂停 → 设置 → 键位调整可见可改
const mob3 = await m.evaluate(async () => {
  const b = window.__BH__; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  b.ui.showPause(b.game.mode);
  await wait(150);
  const pauseVisible = !document.getElementById('pause').classList.contains('hidden');
  const setBtn = document.querySelector('#pause [data-action="settings"]');
  setBtn.click();
  await wait(350);
  const modal = document.getElementById('settings-modal');
  const rows = modal.querySelectorAll('#keybind-list .kb-btn').length;
  const visible = !modal.classList.contains('hidden');
  return { pauseVisible, visible, rows, touchSelectVisible: !!document.getElementById('set-touch-mode') };
});
check('手机端暂停菜单可进入设置并调整键位（20 个动作 + 触控模式开关）', mob3.pauseVisible && mob3.visible && mob3.rows === 20 && mob3.touchSelectVisible, JSON.stringify(mob3));
await m.evaluate(() => { const b = window.__BH__; b.ui.closeAllModals(); b.ui.hidePause(); });
await m.waitForTimeout(300);
await m.screenshot({ path: `${SHOTS}/99_mobile_duel.png` });
check('手机端全程无页面异常', merrs.length === 0, merrs.slice(0, 2).join(' | '));
await ctx2.close();

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== DUEL/MOBILE RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
