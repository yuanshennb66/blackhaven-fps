// 回归测试：对局结束清理角色模型（不残留场景）+ 滑铲过程中可开镜（普通枪 & 狙击镜）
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 160)); });
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
await page.waitForTimeout(400);

const ev = (fn) => page.evaluate(fn);

// ================= 1. 对局结束：场景角色模型清理 =================
await page.click('#mode-cards .mode-card[data-mode="ffa"]');
await page.click('#btn-deploy');
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'ffa', null, { timeout: 15000 });
await page.waitForTimeout(700);
const probe = () => ev(() => {
  const b = window.__BH__;
  const roots = b.scene.children.filter((o) => o.name && o.name.startsWith('bot_')).length;
  return {
    state: b.state, bots: b.game.bots.length, roots,
    plates: document.querySelectorAll('#nameplates .nameplate').length,
    resultsVisible: !document.getElementById('results')?.classList.contains('hidden'),
    projectiles: b.game.projectiles.length, smokes: b.game.smokes.length, targets: b.game.targets.length,
  };
});
const ffaPlay = await probe();
check('大乱斗开局：场景中有 5 个 Bot 模型与名牌', ffaPlay.bots === 5 && ffaPlay.roots === 5 && ffaPlay.plates === 5, JSON.stringify(ffaPlay));

await ev(() => window.__BH__.game._endMatch());
await page.waitForTimeout(300);
const ffaEnd = await probe();
check('对局结束（结算画面）：场景中 Bot 模型 / 名牌 / 投掷物全部清除，无残留', ffaEnd.state === 'ended' && ffaEnd.resultsVisible && ffaEnd.roots === 0 && ffaEnd.plates === 0 && ffaEnd.projectiles === 0 && ffaEnd.smokes === 0, JSON.stringify(ffaEnd));
await page.screenshot({ path: `${SHOTS}/108_results_clean.png` });

await page.click('#results-content [data-action="again"]');
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'ffa', null, { timeout: 15000 });
await page.waitForTimeout(700);
const ffaAgain = await probe();
check('点击「再来一局」：场景中仅 5 个新 Bot 模型（上一局模型已彻底移除，不叠加）', ffaAgain.bots === 5 && ffaAgain.roots === 5 && ffaAgain.plates === 5, JSON.stringify(ffaAgain));

// 返回大厅 → 进入一打一（1 个对手）
await ev(() => window.__BH__.game._endMatch());
await page.waitForTimeout(250);
await page.click('#results-content [data-action="menu"]');
await page.waitForFunction(() => window.__BH__.state === 'menu', null, { timeout: 8000 });
await page.waitForTimeout(400);
await page.click('#mode-cards .mode-card[data-mode="duel"]');
await page.click('#btn-deploy');
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
await page.waitForTimeout(600);
const duelPlay = await probe();
check('一打一开局：场景中仅 1 个对手模型（无上一局残留）', duelPlay.bots === 1 && duelPlay.roots === 1 && duelPlay.plates === 1, JSON.stringify(duelPlay));

await ev(() => window.__BH__.game._endMatch());
await page.waitForTimeout(250);
const duelEnd = await probe();
check('一打一结束：对手模型移除（结算背景干净）', duelEnd.state === 'ended' && duelEnd.roots === 0 && duelEnd.plates === 0, JSON.stringify(duelEnd));
await page.click('#results-content [data-action="again"]');
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
await page.waitForTimeout(600);
const duelAgain = await probe();
check('一打一再开一局：场景中仍只有 1 个对手模型', duelAgain.bots === 1 && duelAgain.roots === 1 && duelAgain.plates === 1, JSON.stringify(duelAgain));

// ================= 2. 滑铲时开镜（步枪 / 普通瞄具） =================
const rifleSlideAds = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.debugGod = true;
  g.loadout = { primary: 'rifle', secondary: 'pistol', melee: 'knife' };
  g._resetAmmo(); g.vm.equip('rifle', { instant: true }); g.weaponId = 'rifle';
  const p = g.player;
  p.pos.set(0, 0, 18.6); p.yaw = 0; p.pitch = 0; p.feetY = 0; p.vx = 0; p.vz = 0; p.grounded = true; p.crouch = false; p.slideCd = 0; p.hp = 100; p.alive = true;
  g.input.adsDown = false;
  g.input.keys.add('KeyW'); g.input.keys.add('ShiftLeft');
  await wait(460);
  const sprinting = g.sprinting;
  g.input.keys.delete('ShiftLeft');
  g._onCrouchPressed();
  const started = p.slideT > 0;
  await wait(90);
  const spreadHip = g.getSpreadDeg();
  g.input.adsDown = true;
  await wait(330);
  const reticle = document.getElementById('ads-reticle');
  const mid = {
    slideActive: p.slideT > 0, slideK: +p.slideK.toFixed(2), adsT: +g.vm.adsT.toFixed(2),
    fov: +b.camera.fov.toFixed(1), scoped: !!g.scoped, reticleShown: !!reticle && reticle.classList.contains('show'),
    spreadAds: +g.getSpreadDeg().toFixed(2), spreadHip: +spreadHip.toFixed(2),
    crosshairHidden: document.getElementById('crosshair').classList.contains('hidden-ch'),
  };
  g.input.adsDown = false;
  g.input.keys.delete('KeyW');
  return { sprinting, started, mid };
});
check('滑铲中按住开镜：步枪成功进入开镜状态（adsT 拉满且滑铲仍在进行）', rifleSlideAds.sprinting && rifleSlideAds.started && rifleSlideAds.mid.slideActive && rifleSlideAds.mid.slideK > 0.6 && rifleSlideAds.mid.adsT > 0.75, JSON.stringify(rifleSlideAds.mid));
check('滑铲开镜：视野放大（FOV 低于基础 78°）+ 显示红点开镜准星 + 开镜后散布下降', rifleSlideAds.mid.fov < 74 && rifleSlideAds.mid.reticleShown && !rifleSlideAds.mid.scoped && rifleSlideAds.mid.spreadAds < rifleSlideAds.mid.spreadHip, JSON.stringify({ fov: rifleSlideAds.mid.fov, hip: rifleSlideAds.mid.spreadHip, ads: rifleSlideAds.mid.spreadAds }));
await page.waitForTimeout(200);
await page.screenshot({ path: `${SHOTS}/109_slide_ads_rifle.png` });

// ================= 3. 滑铲时开镜（AWP 狙击镜） =================
await page.waitForTimeout(700);
const awpSlideAds = await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.debugGod = true;
  g.openShop();
  await wait(120);
  const bought = g.buyItem('weapon', 'awp');
  g.closeShop();
  await wait(250);
  const p = g.player;
  p.pos.set(0, 0, 18.6); p.yaw = 0; p.pitch = 0; p.feetY = 0; p.vx = 0; p.vz = 0; p.grounded = true; p.crouch = false; p.slideCd = 0; p.hp = 100; p.alive = true;
  g.input.adsDown = false;
  g.input.keys.add('KeyW'); g.input.keys.add('ShiftLeft');
  await wait(460);
  const sprinting = g.sprinting;
  g.input.keys.delete('ShiftLeft');
  g._onCrouchPressed();
  const started = p.slideT > 0;
  await wait(90);
  const spreadHip = g.getSpreadDeg();
  g.input.adsDown = true;
  await wait(340);
  const mid = {
    weapon: g.weaponId, vmWeapon: g.vm.currentId, slideActive: p.slideT > 0, slideK: +p.slideK.toFixed(2), adsT: +g.vm.adsT.toFixed(2),
    fov: +b.camera.fov.toFixed(1), scoped: !!g.scoped, bodyScoped: document.body.classList.contains('scoped'),
    spreadAds: +g.getSpreadDeg().toFixed(2), spreadHip: +spreadHip.toFixed(2),
  };
  return { bought: !!bought, sprinting, started, mid };
});
check('滑铲中使用 AWP：成功进入狙击镜视野（scoped + 镜片遮罩），滑铲仍在进行', awpSlideAds.bought && awpSlideAds.sprinting && awpSlideAds.started && awpSlideAds.mid.weapon === 'awp' && awpSlideAds.mid.slideActive && awpSlideAds.mid.slideK > 0.6 && awpSlideAds.mid.adsT > 0.75 && awpSlideAds.mid.scoped && awpSlideAds.mid.bodyScoped, JSON.stringify(awpSlideAds.mid));
check('滑铲狙击开镜：视野明显放大（FOV < 45°）且散布低于腰射滑铲', awpSlideAds.mid.fov < 45 && awpSlideAds.mid.spreadAds < awpSlideAds.mid.spreadHip, JSON.stringify({ fov: awpSlideAds.mid.fov, hip: awpSlideAds.mid.spreadHip, ads: awpSlideAds.mid.spreadAds }));
await page.screenshot({ path: `${SHOTS}/110_slide_ads_awp.png` });

// 松开开镜后恢复
await ev(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.input.adsDown = false; g.input.keys.delete('KeyW'); g.input.keys.delete('ShiftLeft');
  await wait(900);
});
const afterRelease = await ev(() => {
  const b = window.__BH__; const g = b.game; const p = g.player;
  return { adsT: +g.vm.adsT.toFixed(2), scoped: !!g.scoped, slideT: +p.slideT.toFixed(2), bodyScoped: document.body.classList.contains('scoped') };
});
check('松开右键后退出开镜与狙击镜，滑铲结束后恢复站立', afterRelease.adsT < 0.15 && !afterRelease.scoped && !afterRelease.bodyScoped && afterRelease.slideT === 0, JSON.stringify(afterRelease));

check('全程无控制台错误 / 页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== FIXES RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
