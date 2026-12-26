// 回归测试：开镜时另一只手可在屏幕任意空白处划屏瞄准 + 触屏按键全部改为对应物件简易图标（无文字）
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.BH_URL || 'http://127.0.0.1:8080/';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

const initProbe = () => {
  window.__FS_CALLS = [];
  const el = document.documentElement;
  let active = false;
  try { Object.defineProperty(document, 'fullscreenElement', { get: () => (active ? el : null), configurable: true }); } catch (e) { /* ignore */ }
  try {
    const fsFn = function (opts) { window.__FS_CALLS.push({ type: 'fullscreen', opts: opts || null }); active = true; return Promise.resolve(); };
    Element.prototype.requestFullscreen = fsFn;
    Element.prototype.webkitRequestFullscreen = fsFn;
  } catch (e) { /* ignore */ }
  const lockFn = function (o) { window.__FS_CALLS.push({ type: 'lock', o }); return Promise.resolve(); };
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') Object.defineProperty(screen.orientation, 'lock', { value: lockFn, configurable: true });
    else Object.defineProperty(screen, 'orientation', { value: { lock: lockFn, unlock: () => {} }, configurable: true });
  } catch (e) { /* ignore */ }
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ANDROID_UA });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
await page.addInitScript(initProbe);
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
await page.waitForTimeout(500);
await page.locator('#mode-cards .mode-card[data-mode="duel"]').tap();
await page.waitForTimeout(150);
await page.locator('#btn-deploy').tap();
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
await page.waitForTimeout(700);

// ================= 1. 图标替换检查 =================
const icons = await page.evaluate(() => {
  const ids = ['btn-fire', 'btn-ads', 'btn-jump', 'btn-crouch', 'btn-reload', 'btn-inspect', 'btn-knife', 'btn-throw', 'btn-shop', 'btn-score', 'btn-pause'];
  const items = ids.map((id) => {
    const el = document.getElementById(id);
    const svg = el.querySelector('svg.ticon');
    const r = svg ? svg.getBoundingClientRect() : null;
    return { id, hasSvg: !!svg, text: (el.textContent || '').trim(), w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0, aria: el.getAttribute('aria-label') || '' };
  });
  const bar = Array.from(document.querySelectorAll('#mobile-weapon-bar button')).map((b) => {
    const svg = b.querySelector('svg.ticon'); const r = svg ? svg.getBoundingClientRect() : null;
    return { slot: b.dataset.slot, hasSvg: !!svg, text: (b.textContent || '').trim(), w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0, aria: b.getAttribute('aria-label') || '' };
  });
  const knob = document.getElementById('joystick-knob');
  const ksvg = knob.querySelector('svg.ticon'); const kr = ksvg ? ksvg.getBoundingClientRect() : null;
  const knobInfo = { hasSvg: !!ksvg, text: (knob.textContent || '').trim(), w: kr ? Math.round(kr.width) : 0, h: kr ? Math.round(kr.height) : 0 };
  return { items, bar, knob: knobInfo };
});
const allIconsOk = icons.items.every((i) => i.hasSvg && i.text === '' && i.w >= 18 && i.h >= 18 && i.aria) &&
  icons.bar.length === 3 && icons.bar.every((b) => b.hasSvg && b.text === '' && b.w >= 20 && b.h >= 14 && b.aria) &&
  icons.knob.hasSvg && icons.knob.text === '' && icons.knob.w >= 18;
check('触屏 11 个操作键全部改为 SVG 物件图标且无任何文字（保留 aria-label）', icons.items.every((i) => i.hasSvg && i.text === '' && i.w >= 18) && icons.items.every((i) => i.aria), JSON.stringify(icons.items.map((i) => `${i.id}:${i.w}x${i.h}:${i.text || '∅'}`)));
check('武器栏 3 个槽位改为步枪 / 手枪 / 匕首简易图标（无文字）', icons.bar.every((b) => b.hasSvg && b.text === '' && b.w >= 20) && icons.bar.map((b) => b.slot).join(',') === 'primary,secondary,melee', JSON.stringify(icons.bar));
check('移动摇杆中心改为四向箭头图标（无文字）', icons.knob.hasSvg && icons.knob.text === '' && icons.knob.w >= 18, JSON.stringify(icons.knob));
await page.screenshot({ path: 'tools/shots/160_mobile_icons.png' });

// ================= 2. 开镜时划屏（全屏视角区 + 多点触控） =================
const adsSwipe = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const lookZone = document.getElementById('look-zone');
  const lr = lookZone.getBoundingClientRect();
  const leftHit = document.elementFromPoint(40, 120);
  const adsBtn = document.getElementById('btn-ads');
  const ar = adsBtn.getBoundingClientRect();
  const ev = (el, type, id, x, y, extra = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, ...extra }));
  g.debugGod = true;
  g.player.yaw = 0; g.player.pitch = 0;
  // 手指 1：按住瞄准键（开镜）
  ev(adsBtn, 'pointerdown', 11, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(320);
  const adsBefore = { adsDown: b.input.adsDown, adsT: +b.vm.adsT.toFixed(2), fov: +b.camera.fov.toFixed(1), yaw0: +g.player.yaw.toFixed(3) };
  // 手指 2：在屏幕左侧空白处（原 58% 视角区之外）滑动
  ev(lookZone, 'pointerdown', 12, 40, 120);
  for (let i = 1; i <= 6; i++) { ev(lookZone, 'pointermove', 12, 40 + i * 20, 120 - i * 4); await wait(16); }
  ev(lookZone, 'pointerup', 12, 160, 96);
  await wait(120);
  const adsAfter = {
    adsDown: b.input.adsDown, adsT: +b.vm.adsT.toFixed(2), fov: +b.camera.fov.toFixed(1), yaw1: +g.player.yaw.toFixed(3),
    deltaYaw: +(g.player.yaw - adsBefore.yaw0).toFixed(3), deltaPitch: +(g.player.pitch - 0).toFixed(3),
  };
  // 松开瞄准
  ev(adsBtn, 'pointerup', 11, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(250);
  return {
    lookRect: [Math.round(lr.left), Math.round(lr.top), Math.round(lr.width), Math.round(lr.height)], vw: innerWidth, vh: innerHeight,
    leftHitId: leftHit ? (leftHit.id || leftHit.className) : null,
    adsBefore, adsAfter, adsReleased: b.input.adsDown,
  };
});
check('视角滑动区铺满全屏（左侧空白区域也能接收划屏手势）', adsSwipe.lookRect[2] === adsSwipe.vw && adsSwipe.lookRect[3] === adsSwipe.vh && String(adsSwipe.leftHitId).includes('look-zone'), JSON.stringify({ rect: adsSwipe.lookRect, vw: adsSwipe.vw, vh: adsSwipe.vh, hit: adsSwipe.leftHitId }));
check('按住瞄准开镜时，另一只手指在屏幕左侧滑动可正常转动视角（步枪）', adsSwipe.adsBefore.adsDown && adsSwipe.adsBefore.adsT > 0.7 && adsSwipe.adsAfter.adsDown && adsSwipe.adsAfter.adsT > 0.7 && Math.abs(adsSwipe.adsAfter.deltaYaw) > 0.25 && Math.abs(adsSwipe.adsAfter.deltaPitch) > 0.02, JSON.stringify({ before: adsSwipe.adsBefore, after: adsSwipe.adsAfter }));
check('开镜划屏后松开瞄准键：正常退出开镜', adsSwipe.adsReleased === false, `adsDown=${adsSwipe.adsReleased}`);

// ================= 3. AWP 狙击镜开镜时划屏（触屏灵敏度不再被压到几乎转不动） =================
const awpSwipe = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const lookZone = document.getElementById('look-zone');
  const adsBtn = document.getElementById('btn-ads'); const ar = adsBtn.getBoundingClientRect();
  const ev = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 21, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }));
  g.debugGod = true;
  g.openShop(); await wait(120);
  const bought = g.buyItem('weapon', 'awp');
  g.closeShop(); await wait(300);
  g.player.yaw = 0; g.player.pitch = 0;
  ev(adsBtn, 'pointerdown', 21, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(380);
  const before = { weapon: g.weaponId, scoped: !!g.scoped, bodyScoped: document.body.classList.contains('scoped'), adsT: +g.vm.adsT.toFixed(2), fov: +b.camera.fov.toFixed(1), yaw0: +g.player.yaw.toFixed(3) };
  const hitAtCenter = document.elementFromPoint(422, 195);
  ev(lookZone, 'pointerdown', 22, 60, 140);
  for (let i = 1; i <= 6; i++) { ev(lookZone, 'pointermove', 22, 60 + i * 20, 140 - i * 3); await wait(16); }
  ev(lookZone, 'pointerup', 22, 180, 122);
  await wait(120);
  const after = { scoped: !!g.scoped, adsDown: b.input.adsDown, yaw1: +g.player.yaw.toFixed(3), deltaYaw: +(g.player.yaw - before.yaw0).toFixed(3) };
  ev(adsBtn, 'pointerup', 21, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(200);
  return { bought: !!bought, before, after, hitAtCenter: hitAtCenter ? (hitAtCenter.id || hitAtCenter.className) : null };
});
check('AWP 狙击镜开镜期间：另一只手划屏可顺畅转动视角（灵敏度 62%，不再被压到 25% 几乎转不动）', awpSwipe.bought && awpSwipe.before.weapon === 'awp' && awpSwipe.before.scoped && awpSwipe.after.scoped && Math.abs(awpSwipe.after.deltaYaw) > 0.24 && Math.abs(awpSwipe.after.deltaYaw) < 0.55, JSON.stringify({ before: awpSwipe.before, after: awpSwipe.after }));

// ================= 4. 触屏按键功能仍正常（开火图标按钮可开火） =================
const fireOk = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.loadout = { primary: 'rifle', secondary: 'pistol', melee: 'knife' };
  g._resetAmmo(); g.vm.equip('rifle', { instant: true }); g.weaponId = 'rifle';
  g.debugGod = true; await wait(200);
  const btn = document.getElementById('btn-fire'); const r = btn.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const before = g.ammo.rifle.mag;
  btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
  await wait(180);
  btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 0 }));
  await wait(150);
  return { before, after: g.ammo.rifle.mag, fired: g.playerEntity.shots > 0 };
});
check('图标化后的「开火」按钮触屏仍可正常开火', fireOk.after < fireOk.before, JSON.stringify(fireOk));

// ================= 5. 点按切换持续开镜（锁定）后自由划屏 + 按住瞄准键直接拖动瞄准 =================
const toggleSwipe = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const adsBtn = document.getElementById('btn-ads'); const ar = adsBtn.getBoundingClientRect();
  const lookZone = document.getElementById('look-zone');
  const ev = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }));
  b.input.releaseAds();
  g.player.yaw = 0; g.player.pitch = 0;
  // 快速点按瞄准键（<200ms）→ 锁定开镜
  ev(adsBtn, 'pointerdown', 41, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(60);
  ev(adsBtn, 'pointerup', 41, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(320);
  const locked = { adsDown: b.input.adsDown, adsLocked: b.input.adsLocked, adsT: +b.vm.adsT.toFixed(2), lockedCls: adsBtn.classList.contains('locked'), yaw0: +g.player.yaw.toFixed(3) };
  // 锁定后手指已离开按钮：在屏幕任意处划屏
  ev(lookZone, 'pointerdown', 42, 560, 160);
  for (let i = 1; i <= 6; i++) { ev(lookZone, 'pointermove', 42, 560 + i * 18, 160 - i * 2); await wait(16); }
  ev(lookZone, 'pointerup', 42, 668, 148);
  await wait(120);
  const afterSwipe = { adsDown: b.input.adsDown, adsLocked: b.input.adsLocked, adsT: +b.vm.adsT.toFixed(2), yaw1: +g.player.yaw.toFixed(3), deltaYaw: +(g.player.yaw - locked.yaw0).toFixed(3) };
  // 再次点按瞄准键 → 退出开镜
  ev(adsBtn, 'pointerdown', 43, ar.left + ar.width / 2, ar.top + ar.height / 2);
  ev(adsBtn, 'pointerup', 43, ar.left + ar.width / 2, ar.top + ar.height / 2);
  await wait(320);
  const unlocked = { adsDown: b.input.adsDown, adsLocked: b.input.adsLocked, adsT: +b.vm.adsT.toFixed(2), lockedCls: adsBtn.classList.contains('locked') };
  return { locked, afterSwipe, unlocked };
});
check('触屏点按一下瞄准键：进入持续开镜（锁定高亮，松开手指后仍保持开镜）', toggleSwipe.locked.adsDown && toggleSwipe.locked.adsLocked && toggleSwipe.locked.adsT > 0.7 && toggleSwipe.locked.lockedCls, JSON.stringify(toggleSwipe.locked));
check('锁定开镜后手指离开按钮：在屏幕任意位置划屏可顺畅转动视角', toggleSwipe.afterSwipe.adsDown && toggleSwipe.afterSwipe.adsLocked && toggleSwipe.afterSwipe.adsT > 0.7 && Math.abs(toggleSwipe.afterSwipe.deltaYaw) > 0.25, JSON.stringify(toggleSwipe.afterSwipe));
check('再次点按瞄准键：退出锁定开镜并恢复普通视野', toggleSwipe.unlocked.adsDown === false && toggleSwipe.unlocked.adsLocked === false && toggleSwipe.unlocked.adsT < 0.15 && toggleSwipe.unlocked.lockedCls === false, JSON.stringify(toggleSwipe.unlocked));

const holdDrag = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const adsBtn = document.getElementById('btn-ads'); const ar = adsBtn.getBoundingClientRect();
  const ev = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }));
  b.input.releaseAds();
  g.player.yaw = 0; g.player.pitch = 0;
  const cx = ar.left + ar.width / 2, cy = ar.top + ar.height / 2;
  ev(adsBtn, 'pointerdown', 51, cx, cy);
  await wait(260);
  // 按住瞄准键不放，直接拖动手指瞄准（右拇指单指即可开镜瞄准）
  for (let i = 1; i <= 5; i++) { ev(adsBtn, 'pointermove', 51, cx - i * 16, cy - i * 2); await wait(16); }
  await wait(100);
  const during = { adsDown: b.input.adsDown, adsT: +b.vm.adsT.toFixed(2), yaw: +g.player.yaw.toFixed(3), deltaYaw: +g.player.yaw.toFixed(3) };
  ev(adsBtn, 'pointerup', 51, cx - 80, cy - 10);
  await wait(260);
  const after = { adsDown: b.input.adsDown, adsLocked: b.input.adsLocked };
  return { during, after };
});
check('按住瞄准键不松手直接拖动：开镜状态下视角随手势转动（单指也能边开镜边瞄准）', holdDrag.during.adsDown && holdDrag.during.adsT > 0.7 && Math.abs(holdDrag.during.deltaYaw) > 0.2, JSON.stringify(holdDrag.during));
check('按住瞄准键拖动后松手（长按模式）：正常退出开镜，不会误锁定', holdDrag.after.adsDown === false && holdDrag.after.adsLocked === false, JSON.stringify(holdDrag.after));

// ================= 6. 局内枪械模型缩小（减少视野遮挡） =================
const gunSize = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  g.loadout = { primary: 'rifle', secondary: 'pistol', melee: 'knife' };
  g._resetAmmo(); g.vm.equip('rifle', { instant: true }); g.weaponId = 'rifle';
  await wait(150);
  const m = b.vm.models.rifle; const w = b.vm.weapon;
  const raw = m.raw.clone(); raw.position.set(0, 0, 0); raw.updateMatrixWorld(true);
  const box = new b.THREE.Box3().setFromObject(raw);
  const sx = box.getSize(new b.THREE.Vector3()).x;
  return { ratio: +((m.scale * sx) / w.modelLength).toFixed(3), weapon: w.id };
});
check('局内枪械视图模型整体缩小为原来的 80%（减少挡视野）', gunSize.weapon === 'rifle' && Math.abs(gunSize.ratio - 0.8) < 0.02, JSON.stringify(gunSize));
const hudCard = await page.evaluate(() => {
  const el = document.querySelector('.weapon-main'); const r = el.getBoundingClientRect();
  const sub = document.querySelector('.weapon-sub');
  return { w: Math.round(r.width), h: Math.round(r.height), sub: getComputedStyle(sub).display, ammo: parseFloat(getComputedStyle(document.getElementById('hud-ammo')).fontSize) };
});
check('触屏 HUD 武器信息卡缩小（宽度 ≤ 200、高度 ≤ 62、隐藏口径小字、弹药字号 ≤ 20）', hudCard.w <= 200 && hudCard.h <= 62 && hudCard.sub === 'none' && hudCard.ammo <= 20, JSON.stringify(hudCard));

// ================= 7. 实时排行榜与小地图缩小 =================
const hudSmall = await page.evaluate(async () => {
  const b = window.__BH__; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  b.startMode('ffa');
  await wait(900);
  const mm = document.querySelector('.minimap-card').getBoundingClientRect();
  const mw = document.querySelector('.minimap-wrap').getBoundingClientRect();
  const tr = document.querySelector('.hud-tr').getBoundingClientRect();
  const sc = document.querySelector('.score-card').getBoundingClientRect();
  const topBtn = document.getElementById('btn-pause').getBoundingClientRect();
  const rows = document.querySelectorAll('.score-card .sp-row').length;
  const rowFont = parseFloat(getComputedStyle(document.querySelector('.score-card .sp-row')).fontSize);
  return { mmW: Math.round(mm.width), mwW: Math.round(mw.width), trW: Math.round(tr.width), scH: Math.round(sc.height), scW: Math.round(sc.width), trTop: Math.round(tr.top), topBtnBottom: Math.round(topBtn.bottom), rows, rowFont };
});
check('触屏端实时排行榜缩小（宽度 ≤ 155、6 行高度 ≤ 115、行字号 ≤ 9）且不遮挡顶部按钮', hudSmall.trW <= 155 && hudSmall.scW <= 155 && hudSmall.scH <= 115 && hudSmall.rows >= 6 && hudSmall.rowFont <= 9 && hudSmall.trTop >= hudSmall.topBtnBottom, JSON.stringify(hudSmall));
check('触屏端小地图缩小（卡片宽 ≤ 115、地图宽 ≤ 100）', hudSmall.mmW <= 115 && hudSmall.mwW <= 100, JSON.stringify({ mmW: hudSmall.mmW, mwW: hudSmall.mwW }));

// ================= 8. 设置项「开镜划屏」开关（可开可关，持久化） =================
const swipeSetting = await page.evaluate(async () => {
  const b = window.__BH__; const g = b.game; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  b.startMode('duel');
  await wait(900);
  g.debugGod = true;
  g.loadout = { primary: 'rifle', secondary: 'pistol', melee: 'knife' };
  g._resetAmmo(); g.vm.equip('rifle', { instant: true }); g.weaponId = 'rifle';
  b.ui.openModal('settings');
  await wait(200);
  const cb = document.getElementById('set-ads-swipe');
  const visible = !!cb && !document.getElementById('settings-modal').classList.contains('hidden') && cb.checked === true;
  // 关闭「开镜划屏」
  cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  let stored = null; try { stored = JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}'); } catch (e) { /* ignore */ }
  const offState = { adsSwipe: b.settings.adsSwipe, stored: stored?.adsSwipe, cb: cb.checked };
  b.ui.closeAllModals();
  await wait(150);
  const lookZone = document.getElementById('look-zone');
  const ev = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }));
  const swipe = async (pid) => {
    g.player.yaw = 0; g.player.pitch = 0;
    ev(lookZone, 'pointerdown', pid, 520, 170);
    for (let i = 1; i <= 5; i++) { ev(lookZone, 'pointermove', pid, 520 + i * 18, 170 - i * 2); await wait(16); }
    ev(lookZone, 'pointerup', pid, 610, 160);
    await wait(100);
    return +g.player.yaw.toFixed(3);
  };
  // 关闭状态：开镜后划屏不应转动视角
  b.input.adsDown = true; await wait(350);
  const adsTOff = +b.vm.adsT.toFixed(2);
  const yawOff = await swipe(71);
  b.input.adsDown = false; await wait(250);
  // 打开「开镜划屏」
  b.ui.openModal('settings'); await wait(150);
  cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(150);
  stored = null; try { stored = JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}'); } catch (e) { /* ignore */ }
  const onState = { adsSwipe: b.settings.adsSwipe, stored: stored?.adsSwipe, cb: cb.checked };
  b.ui.closeAllModals(); await wait(150);
  b.input.adsDown = true; await wait(350);
  const adsTOn = +b.vm.adsT.toFixed(2);
  const yawOn = await swipe(72);
  b.input.adsDown = false; await wait(200);
  return { visible, offState, adsTOff, yawOff, onState, adsTOn, yawOn };
});
check('设置界面新增「开镜划屏（触屏）」开关：默认开启，可关闭并持久化到本地设置', swipeSetting.visible && swipeSetting.offState.adsSwipe === false && swipeSetting.offState.stored === false && swipeSetting.offState.cb === false && swipeSetting.onState.adsSwipe === true && swipeSetting.onState.stored === true && swipeSetting.onState.cb === true, JSON.stringify({ visible: swipeSetting.visible, off: swipeSetting.offState, on: swipeSetting.onState }));
check('关闭「开镜划屏」后：触屏开镜时滑动屏幕不再转动视角', swipeSetting.adsTOff > 0.7 && Math.abs(swipeSetting.yawOff) < 0.001, JSON.stringify({ adsT: swipeSetting.adsTOff, yawOff: swipeSetting.yawOff }));
check('重新开启「开镜划屏」后：触屏开镜时滑动屏幕恢复转动视角', swipeSetting.adsTOn > 0.7 && Math.abs(swipeSetting.yawOn) > 0.25, JSON.stringify({ adsT: swipeSetting.adsTOn, yawOn: swipeSetting.yawOn }));
await page.waitForTimeout(300);
await page.screenshot({ path: 'tools/shots/161_mobile_smaller_gun.png' });

check('全程无控制台错误 / 页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== ADS TOUCH + ICONS RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
