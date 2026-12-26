// 第三轮更新自动化验证：商店 / 攻防模式（沙二）/ 红点准星 / 滑铲 / 攀爬 / 3 槽位携带 / 6 种近战武器
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.BH_URL || 'http://localhost:5173/';
const SHOTS = 'tools/shots';
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 30000 });
await page.waitForTimeout(600);
const shot = async (name) => { await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const ev = (fn, arg) => page.evaluate(fn, arg);

// ============ 1. 菜单与配装（3 槽位 / 19 件 / 6 种近战） ============
const menu = await ev(() => {
  const b = window.__BH__;
  const cards = Array.from(document.querySelectorAll('#mode-cards .mode-card')).map((c) => c.dataset.mode);
  const slotBtns = Array.from(document.querySelectorAll('#loadout-slots button')).map((x) => x.dataset.slot);
  return { cards, slotBtns, modes: Object.keys(b.game ? { ...{} } : {}), weapons: Object.keys(b.vm.models).length };
});
check('主菜单含 5 个模式（大乱斗/团队/一打一/攻防/训练场）', menu.cards.join(',') === 'ffa,team,duel,attack,training', menu.cards.join(','));
check('军械库 3 个槽位（主武器/副武器/近战）', menu.slotBtns.join(',') === 'primary,secondary,melee', menu.slotBtns.join(','));
check('19 件武器模型全部加载', menu.weapons === 19, `models=${menu.weapons}`);

const loadout = await ev(() => {
  const b = window.__BH__;
  document.querySelector('#loadout-slots button[data-slot="melee"]').click();
  const meleeChips = Array.from(document.querySelectorAll('#loadout-tabs button')).map((x) => x.dataset.weapon);
  document.querySelector('#loadout-tabs button[data-weapon="katana"]').click();
  const s1 = { ...b.settings.loadout };
  const label = document.getElementById('ls-melee').textContent;
  document.querySelector('#loadout-slots button[data-slot="primary"]').click();
  const primaryChips = Array.from(document.querySelectorAll('#loadout-tabs button')).map((x) => x.dataset.weapon);
  document.querySelector('#loadout-tabs button[data-weapon="ak47"]').click();
  document.querySelector('#loadout-slots button[data-slot="secondary"]').click();
  document.querySelector('#loadout-tabs button[data-weapon="deagle"]').click();
  const s2 = { ...b.settings.loadout };
  return { meleeChips, primaryChips, s1, s2, label, stored: JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}').loadout };
});
check('近战武器共 6 种（暗刃/突击匕首/蝴蝶刀/爪子刀/爪刀/武士刀）', loadout.meleeChips.join(',') === 'knife,dagger,butterfly,karambit,talon,katana', loadout.meleeChips.join(','));
check('主武器可选 10 把（步枪/冲锋枪/狙击枪）', loadout.primaryChips.length === 10, loadout.primaryChips.join(','));
check('配装持久化：主武器 AK-47 / 副武器 沙鹰 / 近战 武士刀', loadout.s2.primary === 'ak47' && loadout.s2.secondary === 'deagle' && loadout.s2.melee === 'katana' && loadout.stored && loadout.stored.melee === 'katana', JSON.stringify(loadout.s2));
await shot('80_menu_loadout');

// ============ 2. 攻防模式：沙二地图 + 购买阶段 + 金钱商店 ============
await ev(() => { const b = window.__BH__; b.startMode('attack'); });
await page.waitForTimeout(500);
const atk0 = await ev(() => {
  const b = window.__BH__;
  const g = b.game;
  return {
    state: g.state, worldMap: b.world.mapId, activeDust: b.worlds.dust.group.visible, portHidden: !b.worlds.port.group.visible,
    roundState: g.attack?.roundState, round: g.attack?.round, money: g.money, free: g.moneyFree,
    bots: g.bots.map((x) => x.team).sort().join(','), px: g.player.pos.x, pz: g.player.pos.z,
    loadout: { ...g.loadout }, weapon: g.weaponId, hp: g.player.hp,
    shopAllowed: g._shopAllowed(), colliders: b.world.colliders.length, buckets: b.world.staticBucketCount,
    dustRegions: (b.world.regions || []).length,
  };
});
check('攻防模式激活沙二地图（Dust2World）', atk0.worldMap === 'dust2' && atk0.activeDust && atk0.portHidden, `map=${atk0.worldMap} colliders=${atk0.colliders} buckets=${atk0.buckets}`);
check('攻防模式 3V3（2 名进攻 AI 队友 + 3 名防守 AI）', atk0.bots === 'alpha,alpha,bravo,bravo,bravo', atk0.bots);
check('攻防模式以购买阶段开始，初始金钱 $800', atk0.roundState === 'buy' && atk0.money === 800 && atk0.free === false, `state=${atk0.roundState} money=${atk0.money}`);
check('玩家携带菜单配装（AK-47 / 沙鹰 / 武士刀）', atk0.loadout.primary === 'ak47' && atk0.loadout.secondary === 'deagle' && atk0.loadout.melee === 'katana' && atk0.weapon === 'ak47', JSON.stringify(atk0.loadout));
check('攻防模式开局可打开商店', atk0.shopAllowed === true);
await page.waitForTimeout(400);
await shot('81_dust_spawn');

const shop1 = await ev(() => {
  const b = window.__BH__;
  const g = b.game;
  const opened = g.openShop();
  const st = g.state;
  const r1 = g.buyItem('armor', 'vest');
  const m1 = g.money;
  const r2 = g.buyItem('throw', 'he');
  const r3 = g.buyItem('throw', 'flash');
  const r4 = g.buyItem('weapon', 'ak47');
  return { opened, st, r1, m1, r2, r3, r4, armor: g.player.armor, helmet: g.player.helmet, money: g.money, he: g.throwables.he, shopVisible: !document.getElementById('shop-modal').classList.contains('hidden'), moneyText: document.getElementById('shop-money').textContent };
});
check('按 B 打开商店并暂停战斗', shop1.opened && shop1.st === 'shop' && shop1.shopVisible, `state=${shop1.st}`);
check('攻防模式购买防弹衣 $650 → 护甲 100 / 余 $150', shop1.r1.ok && shop1.armor === 100 && shop1.m1 === 150, `money=${shop1.m1} msg=${shop1.r1.msg}`);
check('金钱不足时无法购买（高爆 $300 / 闪光 $200）', !shop1.r2.ok && !shop1.r3.ok, `${shop1.r2.msg}/${shop1.r3.msg}`);
check('已装备武器不可重复购买', !shop1.r4.ok, shop1.r4.msg);
await page.waitForTimeout(350);
await shot('82_shop_attack');
await ev(() => { window.__BH__.game.closeShop(); });
await page.waitForTimeout(200);

// ============ 3. 沙二地图导航 / 结构 ============
const nav = await ev(() => {
  const b = window.__BH__;
  const w = b.worlds.dust;
  let free = 0;
  for (let i = 0; i < w.navBlocked.length; i++) if (!w.navBlocked[i]) free++;
  const p1 = w.findPath(0, 50, 38, -28);
  const p2 = w.findPath(0, -50, 38, -28);
  const p3 = w.findPath(0, 50, -38, -28);
  const p4 = w.findPath(38, 8, 38, -20);
  const p5 = w.findPath(0, 50, 0, -50);
  const mods = Object.keys(w.dustModules || {});
  return { free, l1: p1?.length || 0, l2: p2?.length || 0, l3: p3?.length || 0, l4: p4?.length || 0, l5: p5?.length || 0, spawnValid: w.spawnValid.every(Boolean), mods, sites: Object.keys(w.bombsites || {}) };
});
check('沙二地图由 sculta 模块拼装（10 个模块）', nav.mods.length === 10, nav.mods.join(','));
check('沙二导航网格可通行（T→A / CT→A / T→B / A 大道 / 中路→CT 全部有路径）', nav.free > 800 && nav.l1 > 0 && nav.l2 > 0 && nav.l3 > 0 && nav.l4 > 0 && nav.l5 > 0, `free=${nav.free} paths=${nav.l1}/${nav.l2}/${nav.l3}/${nav.l4}/${nav.l5}`);
check('沙二出生点全部有效 + 包点 A/B 已定义', nav.spawnValid && nav.sites.join(',') === 'A,B');
await ev(() => {
  const b = window.__BH__; const g = b.game; const p = g.player;
  // 俯瞰 A 包点
  p.pos.set(33, 0, -22); p.yaw = -0.62; p.pitch = -0.02; p.feetY = 0; p.vx = 0; p.vz = 0;
});
await page.waitForTimeout(350);
await shot('83_dust_a_site');
await ev(() => {
  const g = window.__BH__.game; const p = g.player;
  p.pos.set(0, 0, 14); p.yaw = 0.02; p.pitch = -0.01; p.feetY = 0;
});
await page.waitForTimeout(350);
await shot('84_dust_mid');

// ============ 4. 安放炸弹 → 引爆 → 回合胜利 ============
const plantStart = await ev(() => {
  const b = window.__BH__; const g = b.game; const p = g.player;
  g.attack.roundTime = 0.05;
  return true;
});
await page.waitForTimeout(400);
const live = await ev(() => {
  const g = window.__BH__.game;
  const p = g.player;
  p.pos.set(38.5, 0, -28); p.yaw = 0.4; p.feetY = 0; p.vx = 0; p.vz = 0;
  g.input.keys.add('KeyE');
  return { roundState: g.attack.roundState, atSite: !!g._bombsiteAt(p.pos.x, p.pos.z) };
});
check('购买倒计时结束进入回合进行中', live.roundState === 'live', live.roundState);
await page.waitForTimeout(1700);
await shot('85_dust_planting');
const planting = await ev(() => {
  const g = window.__BH__.game;
  return { plantT: g.attack.plantT, planting: !!g.planting, progress: g.planting?.progress || 0 };
});
check('站在 A 包点按住安放键 → 出现安放进度条', planting.planting && planting.plantT > 1.0 && planting.plantT < 3.3, `plantT=${planting.plantT.toFixed(2)}`);
await page.waitForTimeout(2300);
const planted = await ev(() => {
  const g = window.__BH__.game;
  g.input.keys.delete('KeyE');
  return { roundState: g.attack.roundState, bomb: g.attack.bomb.state, timer: g.attack.bomb.timer, money: g.money, mesh: !!g.bombMesh };
});
check('安放完成：炸弹进入倒计时 35s，奖励 +$300', planted.roundState === 'planted' && planted.bomb === 'planted' && planted.timer > 30 && planted.mesh && planted.money === 450, `timer=${planted.timer.toFixed(1)} money=${planted.money}`);
await page.waitForTimeout(300);
await shot('86_dust_bomb_planted');
await ev(() => { const g = window.__BH__.game; g.attack.bomb.timer = 0.4; });
await page.waitForTimeout(800);
const ended = await ev(() => {
  const g = window.__BH__.game;
  return { roundState: g.attack.roundState, wins: { ...g.attack.wins }, money: g.money, alive: g.player.alive };
});
check('炸弹引爆 → 进攻方赢下回合，回合奖励 +$3000', ended.roundState === 'ended' && ended.wins.alpha === 1 && ended.wins.bravo === 0 && ended.money === 3450, JSON.stringify(ended));
await page.waitForTimeout(4300);
const round2 = await ev(() => {
  const g = window.__BH__.game;
  return { round: g.attack.round, roundState: g.attack.roundState, alive: g.player.alive, hp: g.player.hp, money: g.money, bots: g.bots.filter((b) => b.alive).length, site: g.attack.site };
});
check('回合结束后自动进入第 2 回合（购买阶段，玩家与 Bot 满员重生）', round2.round === 2 && round2.roundState === 'buy' && round2.alive && round2.hp === 100 && round2.bots === 5, JSON.stringify(round2));

// ============ 5. 防守方拆弹 → 防守方赢下回合 ============
await ev(() => { const g = window.__BH__.game; g.attack.roundTime = 0.05; });
await page.waitForTimeout(350);
await ev(() => {
  const g = window.__BH__.game; const p = g.player;
  p.pos.set(38.5, 0, -28); p.yaw = 0.4; p.feetY = 0; p.vx = 0; p.vz = 0;
  g.input.keys.add('KeyE');
});
await page.waitForTimeout(3800);
const planted2 = await ev(() => {
  const g = window.__BH__.game;
  g.input.keys.delete('KeyE');
  const bot = g.bots.find((b) => b.team === 'bravo' && b.alive);
  if (bot) { bot.pos.set(g.attack.bomb.x + 0.8, bot.pos.y, g.attack.bomb.z + 0.6); bot.feetY = 0; bot.objectiveGoal = { x: bot.pos.x, z: bot.pos.z }; }
  return { roundState: g.attack.roundState, bot: !!bot };
});
await page.waitForTimeout(2200);
await shot('87_dust_defusing');
await page.waitForTimeout(2600);
const defused = await ev(() => {
  const g = window.__BH__.game;
  return { roundState: g.attack.roundState, wins: { ...g.attack.wins }, money: g.money };
});
check('防守方 Bot 靠近炸弹拆弹 4 秒 → 防守方赢下回合，进攻方获败方奖励 +$1400', planted2.roundState === 'planted' && defused.roundState === 'ended' && defused.wins.bravo === 1 && defused.wins.alpha === 1 && defused.money === 5150, JSON.stringify(defused));

// ============ 6. 免费模式商店（训练场）+ 3 槽位切换 ============
await ev(() => { const b = window.__BH__; b.startMode('training'); });
await page.waitForTimeout(700);
const trainShop = await ev(() => {
  const b = window.__BH__; const g = b.game;
  const opened = g.openShop();
  const r1 = g.buyItem('weapon', 'awp');
  const r2 = g.buyItem('armor', 'vesthelm');
  g.throwables = { he: 0, flash: 0, smoke: 0 };
  const r3 = g.buyItem('throw', 'he');
  const r4 = g.buyItem('throw', 'flash');
  const r4b = g.buyItem('throw', 'flash');
  const r4c = g.buyItem('throw', 'flash');
  const r5 = g.buyItem('throw', 'smoke');
  const r6 = g.buyItem('throw', 'he');
  return { opened, free: g.moneyFree, money: g.money, r1, r2, r3, r4, r4b, r4c, r5, r6, armor: g.player.armor, helmet: g.player.helmet, loadout: { ...g.loadout }, weapon: g.weaponId, nades: { ...g.throwables }, shopText: document.getElementById('shop-money').textContent };
});
check('非攻防模式商店免费（金钱不变）', trainShop.opened && trainShop.free && trainShop.money === 0 && /免费/.test(trainShop.shopText), trainShop.shopText);
check('免费领取 AWP 主武器 → 立即装备', trainShop.r1.ok && trainShop.loadout.primary === 'awp' && trainShop.weapon === 'awp', trainShop.r1.msg);
check('免费领取 防弹衣+头盔 → 护甲 100 + 头盔', trainShop.r2.ok && trainShop.armor === 100 && trainShop.helmet === true);
check('免费领取投掷物：高爆×1 / 闪光×2 / 烟雾×1，超出携带上限被拒绝', trainShop.r3.ok && trainShop.r4.ok && trainShop.r4b.ok && !trainShop.r4c.ok && trainShop.r5.ok && !trainShop.r6.ok && trainShop.nades.he === 1 && trainShop.nades.flash === 2 && trainShop.nades.smoke === 1, JSON.stringify(trainShop.nades));
await shot('88_shop_free');
await ev(() => { window.__BH__.game.closeShop(); });
await page.waitForTimeout(250);

// 槽位切换（数字键 2 / 3 / 1）
const slots = await ev(async () => {
  const b = window.__BH__; const g = b.game;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  g.selectSlot('secondary'); await wait(650); out.secondary = g.weaponId;
  g.selectSlot('melee'); await wait(900); out.melee = g.weaponId;
  g.selectSlot('primary'); await wait(900); out.primary = g.weaponId;
  out.ammoKeys = Object.keys(g.ammo).sort();
  out.loadoutCount = Object.keys(g.loadout).length;
  return out;
});
check('3 槽位切换：2→副武器(沙鹰) / 3→近战(武士刀) / 1→主武器(AWP)', slots.secondary === 'deagle' && slots.melee === 'katana' && slots.primary === 'awp', JSON.stringify(slots));
check('仅携带 3 件武器（弹药表只有 3 项）', slots.loadoutCount === 3 && slots.ammoKeys.length === 3, slots.ammoKeys.join(','));

// 开镜：红点准星（仅一个红点，无十字线）
const scope = await ev(async () => {
  const b = window.__BH__; const g = b.game;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.input.adsDown = true;
  await wait(600);
  const scoped = g.scoped;
  const overlay = document.getElementById('scope-overlay');
  const style = getComputedStyle(overlay);
  const lines = document.querySelectorAll('.scope-line').length;
  const dots = document.querySelectorAll('.scope-dot').length;
  const reticleRings = document.querySelectorAll('#ads-reticle .ar-ring').length;
  const reticleDots = document.querySelectorAll('#ads-reticle .ar-dot').length;
  return { scoped, visible: style.display !== 'none' && style.opacity !== '0', lines, dots, reticleRings, reticleDots };
});
await page.waitForTimeout(200);
await shot('89_scope_red_dot');
check('AWP 开镜：瞄准镜覆盖层仅保留 1 个红点（无十字线 / 无环）', scope.scoped && scope.visible && scope.lines === 0 && scope.dots === 1, JSON.stringify(scope));
check('普通开镜准星也仅一个红点（无外环）', scope.reticleRings === 0 && scope.reticleDots === 1);
await ev(() => { const g = window.__BH__.game; g.input.adsDown = false; });

// ============ 7. 6 种近战武器：重量 → 切换时长 / 伤害 / 距离 ============
const melee = await ev(async () => {
  const b = window.__BH__; const g = b.game;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { switch: {}, hits: {} };
  const ids = ['knife', 'dagger', 'butterfly', 'karambit', 'talon', 'katana'];
  // 切换时长
  for (const id of ids) {
    g.loadout.melee = id;
    g._giveAmmo(id);
    if (g.weaponId === id) { g.selectSlot('primary'); await wait(950); }
    g.vm.equip(g.loadout.primary, { instant: true });
    g.weaponId = g.loadout.primary;
    g.vm.isSwitching = false;
    g.requestSwitch(id);
    const dur = g.vm.switching?.dur || 0;
    out.switch[id] = Number(dur.toFixed(2));
    await wait(Math.ceil((dur + 0.18) * 1000));
  }
  return out;
});
check('近战切换速度随重量变化（爪子刀 0.30s 最快 → 武士刀 0.72s 最慢）',
  melee.switch.karambit === 0.3 && melee.switch.butterfly === 0.34 && melee.switch.dagger === 0.32 && melee.switch.knife === 0.46 && melee.switch.talon === 0.5 && melee.switch.katana === 0.72,
  JSON.stringify(melee.switch));

const meleeHit = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // 切到 FFA 生成 Bot 作靶
  b.startMode('ffa');
  await wait(600);
  const p = g.player; const bot = g.bots.find((x) => x.alive);
  const out = {};
  const place = (dist) => {
    p.pos.set(0, 0, 0); p.feetY = 0; p.yaw = 0; p.pitch = -Math.atan2(0.55, dist); // 面向 -Z 并瞄准躯干
    bot.pos.set(0, bot.pos.y, -dist); bot.feetY = 0; bot.hp = 100; bot.alive = true; bot.spawnProtectUntil = 0;
  };
  for (const [id, dist] of [['katana', 2.8], ['karambit', 2.0], ['knife', 2.4], ['dagger', 2.1], ['butterfly', 1.9], ['talon', 2.3]]) {
    g.loadout.melee = id; g._giveAmmo(id);
    g.vm.equip(id, { instant: true }); g.weaponId = id; g.vm.isSwitching = false; g.vm.isReloading = false; g.vm.isInspecting = false; g.fireCooldown = 0;
    place(dist);
    const hp0 = bot.hp;
    g.tryKnife();
    out[id] = { dmg: hp0 - bot.hp, dist };
    await wait(120);
  }
  // 远距离对比：武士刀 3.0m 仍可命中，爪子刀 2.9m 挥空
  g.loadout.melee = 'katana'; g._giveAmmo('katana');
  g.vm.equip('katana', { instant: true }); g.weaponId = 'katana'; g.vm.isSwitching = false; g.fireCooldown = 0;
  place(3.0); g.tryKnife(); out.katanaFar = { dmg: 100 - bot.hp, dist: 3.0 };
  await wait(120);
  g.loadout.melee = 'karambit'; g._giveAmmo('karambit');
  g.vm.equip('karambit', { instant: true }); g.weaponId = 'karambit'; g.vm.isSwitching = false; g.fireCooldown = 0;
  place(3.2); g.tryKnife(); out.karambitFar = { dmg: 100 - bot.hp, dist: 3.2 };
  await wait(120);
  return out;
});
check('近战射程差异：武士刀 3.0m 仍命中，爪子刀 3.2m 挥空（射程 2.1m）', meleeHit.katanaFar.dmg > 0 && meleeHit.karambitFar.dmg === 0, JSON.stringify({ k: meleeHit.katanaFar, c: meleeHit.karambitFar }));
const meleeBase = { butterfly: 62, karambit: 58, dagger: 68, talon: 84, knife: 90, katana: 112 };
const meleeOk = Object.keys(meleeBase).every((id) => meleeHit[id].dmg > 0 && meleeHit[id].dmg <= Math.min(100, Math.ceil(meleeBase[id] * 1.36)) && meleeHit[id].dmg >= Math.floor(meleeBase[id] * 0.58));
check('近战单发伤害随武器不同且与配置一致（蝴蝶刀 62 / 爪子刀 58 / 突击匕首 68 / 爪刀 84 / 暗刃 90 / 武士刀 112，含部位与背刺倍率）', meleeOk && meleeHit.katana.dmg >= 78, JSON.stringify(meleeHit));

// ============ 8. 滑铲 ============
const slide = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  b.startMode('training');
  await wait(550);
  g.loadout = { primary: 'rifle', secondary: 'pistol', melee: 'knife' };
  g._resetAmmo(); g.vm.equip('rifle', { instant: true }); g.weaponId = 'rifle';
  const p = g.player;
  p.pos.set(0, 0, 68.5); p.yaw = 0; p.pitch = -0.03; p.feetY = 0; p.vx = 0; p.vz = 0; p.grounded = true; p.crouch = false; p.slideCd = 0; p.hp = 100;
  g.input.keys.add('KeyW'); g.input.keys.add('ShiftLeft');
  await wait(480);
  const sprinting = g.sprinting;
  g.input.keys.delete('ShiftLeft');
  g._onCrouchPressed();
  const started = p.slideT > 0;
  await wait(230);
  const mid = { slideK: p.slideK, slideT: p.slideT, speed: Math.hypot(p.vx, p.vz), camY: b.camera.position.y, crouch: p.crouch };
  return { sprinting, started, mid };
});
await shot('90_slide');
check('冲刺中按蹲伏触发滑铲（进入滑铲状态）', slide.sprinting && slide.started, JSON.stringify(slide.mid));
check('滑铲中：低身位（相机降低）+ 高速前滑', slide.mid.slideK > 0.6 && slide.mid.speed > 4.5 && slide.mid.camY < 1.5, `camY=${slide.mid.camY.toFixed(2)} speed=${slide.mid.speed.toFixed(1)}`);
await page.waitForTimeout(900);
const slideEnd = await ev(() => {
  const g = window.__BH__.game; const p = g.player;
  g.input.keys.delete('KeyW');
  return { slideT: p.slideT, slideK: p.slideK, grounded: p.grounded };
});
check('滑铲结束自动恢复站立', slideEnd.slideT === 0 && slideEnd.slideK < 0.2, JSON.stringify(slideEnd));

// ============ 9. 攀爬（黑港 + 沙二） ============
const climb = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const p = g.player; const w = g.world;
  // 黑港：优先找木箱（高度约 1.3m，便于展示攀爬动作），否则退而求其次找矮掩体 / 平台
  const okCand = (c) => c.walkable && c.blocksMovement && (c.maxY - c.minY) > 0.7 && c.maxY <= 3.0 && (c.maxX - c.minX) >= 1.2 && (c.maxZ - c.minZ) >= 0.8 && Math.abs((c.minX + c.maxX) / 2) < 66 && Math.abs((c.minZ + c.maxZ) / 2) < 66;
  const cand = w.colliders.find((c) => c.tag === 'crate' && okCand(c)) || w.colliders.find((c) => ['barrier', 'platform'].includes(c.tag) && okCand(c));
  if (!cand) return { found: false };
  const cx = (cand.minX + cand.maxX) / 2;
  p.pos.set(cx, 0, cand.maxZ + 0.5); p.feetY = 0; p.grounded = true; p.yaw = 0; p.pitch = 0; p.vx = 0; p.vz = 0; p.climbing = null; p.slideT = 0;
  g._jumpRequested = true;
  await wait(260);
  const during = { climbing: !!p.climbing, climbK: g.climbK, feetY: p.feetY, tag: cand.tag, top: cand.maxY };
  return { found: true, during };
});
await shot('91_climb_port');
check('黑港：面向箱子按跳跃触发攀爬动作（播放攀爬姿态）', climb.found && climb.during.climbing && climb.during.climbK > 0.15, JSON.stringify(climb.during));
await page.waitForTimeout(900);
const climbed = await ev(() => {
  const g = window.__BH__.game; const p = g.player;
  return { climbing: !!p.climbing, feetY: p.feetY, grounded: p.grounded };
});
check('攀爬完成后站上障碍物顶部', !climbed.climbing && climbed.feetY > 0.7 && climbed.grounded, JSON.stringify(climbed));

const climbDust = await ev(async () => {
  const b = window.__BH__; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  b.startMode('attack');
  await wait(500);
  const g = b.game; const p = g.player;
  // 沙二 A 包点平台旁的平顶附属屋（(27.5,-16.5) 旋转 90°，高 2.97m）
  p.pos.set(27.5, 0, -13.9); p.feetY = 0; p.grounded = true; p.yaw = 0; p.pitch = 0; p.vx = 0; p.vz = 0; p.climbing = null;
  g._jumpRequested = true;
  await wait(300);
  const during = { climbing: !!p.climbing, climbK: g.climbK };
  return during;
});
await shot('92_climb_dust');
check('沙二：建筑物（平顶附属屋 2.97m）可攀爬', climbDust.climbing === true, JSON.stringify(climbDust));
await page.waitForTimeout(900);
const climbedDust = await ev(() => {
  const g = window.__BH__.game; const p = g.player;
  return { climbing: !!p.climbing, feetY: p.feetY, grounded: p.grounded };
});
check('沙二：攀爬后站上屋顶（高度 ≈ 2.97m）', !climbedDust.climbing && Math.abs(climbedDust.feetY - 2.97) < 0.2 && climbedDust.grounded, JSON.stringify(climbedDust));
await page.waitForTimeout(300);
await shot('93_dust_roof');

// ============ 10. 投掷物：高爆 / 闪光 / 烟雾 ============
await ev(() => { const b = window.__BH__; b.startMode('training'); });
await page.waitForTimeout(600);
const nade = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const p = g.player;
  const out = {};
  // 高爆手雷：投向前方地面
  p.pos.set(0, 0, 64); p.feetY = 0; p.yaw = 0; p.pitch = -0.25; p.vx = 0; p.vz = 0;
  g.throwables = { he: 1, flash: 1, smoke: 1 }; g.nadeIdx = 0;
  out.heThrown = g.throwNade();
  await wait(400);
  out.projectiles1 = g.projectiles.length;
  await wait(2200);
  out.afterHe = { projectiles: g.projectiles.length, flashUntil: g.flashUntil, smokes: g.smokes.length };
  // 闪光弹
  g.nadeIdx = 1;
  p.pitch = -0.2;
  out.flashThrown = g.throwNade();
  await wait(1900);
  out.flashUntil = g.flashUntil;
  out.flashOverlay = parseFloat(document.getElementById('flash-overlay').style.opacity || '0');
  // 烟雾弹
  g.nadeIdx = 2;
  out.smokeThrown = g.throwNade();
  await wait(2100);
  out.smokes = g.smokes.length;
  const s0 = g.smokes[0];
  out.smokeBlock = s0 ? g.smokeBlocks(s0.x, 1.5, s0.z + 6, s0.x, 1.5, s0.z - 6) : false;
  out.smokeBlockFar = g.smokeBlocks(70, 1.5, 70, 70, 1.5, 60);
  return out;
});
check('投掷高爆手雷（生成飞行物并爆炸消失）', nade.heThrown && nade.projectiles1 === 1 && nade.afterHe.projectiles === 0, JSON.stringify(nade.afterHe));
check('投掷闪光弹：致盲玩家（白色闪光遮罩 + 计时）', nade.flashThrown && nade.flashUntil > 0 && nade.flashOverlay > 0.1, `until=${nade.flashUntil?.toFixed(2)} overlay=${nade.flashOverlay}`);
check('投掷烟雾弹：生成烟幕并阻挡视线判定', nade.smokeThrown && nade.smokes === 1 && nade.smokeBlock === true && nade.smokeBlockFar === false, `smokes=${nade.smokes}`);
await ev(() => {
  const b = window.__BH__; const g = b.game; const p = g.player;
  const s = g.smokes[0];
  if (s) {
    p.pos.set(s.x + 1.5, 0, s.z + 10); p.feetY = 0; p.vx = 0; p.vz = 0; p.yaw = 0.12; p.pitch = -0.02;
  }
});
await page.waitForTimeout(280);
await shot('94_smoke');

const nadeDmg = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  b.startMode('ffa');
  await wait(500);
  const p = g.player; const bot = g.bots.find((x) => x.alive);
  p.pos.set(10, 0, 10); p.feetY = 0; p.yaw = 0; p.pitch = -0.3; p.vx = 0; p.vz = 0;
  bot.pos.set(10, bot.pos.y, 4.2); bot.feetY = 0; bot.hp = 100; bot.alive = true; bot.spawnProtectUntil = 0;
  bot.update = () => {};
  g._spawnProjectile('he', new b.THREE.Vector3(bot.pos.x + 0.6, 0.3, bot.pos.z + 0.5), new b.THREE.Vector3(0, 0, 0), true);
  await wait(2400);
  return { botHp: bot.hp, botAlive: bot.alive };
});
check('高爆手雷对范围内敌人造成爆炸伤害', nadeDmg.botHp < 100, JSON.stringify(nadeDmg));

// 护甲减伤
const armorTest = await ev(async () => {
  const b = window.__BH__; const g = b.game;
  const p = g.player;
  g.debugGod = false;
  p.alive = true; p.hp = 100; p.armor = 100; p.helmet = true; p.spawnProtectUntil = 0;
  g._applyPlayerDamage(40, null, 'chest', false);
  const afterChest = { hp: p.hp, armor: p.armor };
  p.hp = 100; p.armor = 100; p.helmet = true;
  g._applyPlayerDamage(40, null, 'head', true);
  const afterHead = { hp: p.hp, armor: p.armor };
  p.hp = 100; p.armor = 0; p.helmet = false;
  g._applyPlayerDamage(40, null, 'chest', false);
  const noArmor = { hp: p.hp };
  return { afterChest, afterHead, noArmor };
});
check('护甲减伤：躯干 40 → 约 23 伤害（护甲吸收 42%）', armorTest.afterChest.hp > 70 && armorTest.afterChest.hp < 80 && armorTest.afterChest.armor < 100, JSON.stringify(armorTest.afterChest));
check('头盔减伤：爆头 40 伤害明显低于无护甲', armorTest.afterHead.hp > armorTest.noArmor.hp, JSON.stringify(armorTest));

// ============ 11. 最终：无控制台报错 ============
check('全程无控制台错误 / 页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
