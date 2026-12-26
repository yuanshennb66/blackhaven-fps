import { chromium } from 'playwright-core';
import fs from 'node:fs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'tools/shots';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + detail : ''}`); };

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });

async function newMobilePage(viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR ' + (e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
  await page.goto(process.env.BH_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
  await page.waitForTimeout(900);
  return { page, logs, ctx };
}

// ============ 横屏手机 844x390 ============
{
  const { page, logs, ctx } = await newMobilePage({ width: 844, height: 390 });
  let r = await page.evaluate(() => ({
    touchMode: window.__BH__.input.touchMode, bodyClass: document.body.classList.contains('touch-mode'),
    coarse: matchMedia('(pointer: coarse)').matches, maxTouch: navigator.maxTouchPoints,
    fireDisplay: getComputedStyle(document.getElementById('btn-fire')).display,
    joystickDisplay: getComputedStyle(document.getElementById('joystick')).display,
    hintDisplay: getComputedStyle(document.getElementById('key-hints')).display,
  }));
  check('触屏自动识别与触控 UI 显示', r.touchMode && r.bodyClass && r.fireDisplay !== 'none' && r.joystickDisplay !== 'none' && r.hintDisplay === 'none', JSON.stringify(r));
  await page.screenshot({ path: `${outDir}/40_mobile_menu.png` });
  // 点击训练场卡片与部署
  await page.locator('#mode-cards .mode-card[data-mode="training"]').tap();
  await page.waitForTimeout(120);
  await page.locator('#btn-deploy').tap();
  await page.waitForFunction(() => window.__BH__.state === 'playing' && !window.__BH__.vm.isSwitching, { timeout: 15000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${outDir}/41_mobile_training.png` });

  // 开火按钮（按住）
  const before = await page.evaluate(() => ({ mag: window.__BH__.game.ammo.rifle.mag, shots: window.__BH__.game.playerEntity.shots }));
  const fire = page.locator('#btn-fire');
  const fb = await fire.boundingBox();
  await page.evaluate(({ x, y }) => {
    const el = document.getElementById('btn-fire');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
  }, { x: fb.x + fb.width / 2, y: fb.y + fb.height / 2 });
  await page.waitForTimeout(600);
  await page.evaluate(({ x, y }) => {
    const el = document.getElementById('btn-fire');
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 0 }));
  }, { x: fb.x + fb.width / 2, y: fb.y + fb.height / 2 });
  const after = await page.evaluate(() => ({ mag: window.__BH__.game.ammo.rifle.mag, shots: window.__BH__.game.playerEntity.shots, fireDown: window.__BH__.input.fireDown }));
  check('触屏开火按钮', after.shots > before.shots && after.mag < before.mag && !after.fireDown, JSON.stringify({ before, after }));

  // 摇杆移动
  r = await page.evaluate(() => {
    const el = document.getElementById('joystick'); const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: cx + 4, clientY: cy - 50, buttons: 1 }));
    const b = window.__BH__;
    return { moveX: +b.input.moveX.toFixed(2), moveY: +b.input.moveY.toFixed(2) };
  });
  await page.waitForTimeout(700);
  const moved = await page.evaluate(() => {
    const b = window.__BH__, g = b.game;
    const p = g.player.pos.z;
    const el = document.getElementById('joystick');
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 31, pointerType: 'touch', isPrimary: true }));
    return { z: +p.toFixed(2), moveY: b.input.moveY };
  });
  check('虚拟摇杆推动与移动', r.moveY > 0.6 && moved.z < 71.3 && moved.moveY === 0, JSON.stringify({ r, moved }));

  // 滑动视角
  r = await page.evaluate(() => {
    const b = window.__BH__, g = b.game;
    const yaw0 = g.player.yaw;
    const el = document.getElementById('look-zone'); const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width * 0.5, y = rect.top + rect.height * 0.5;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x + 70, clientY: y - 10, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x + 70, clientY: y - 10 }));
    return { yaw0, lookDX: b.input.lookDX };
  });
  await page.waitForTimeout(400);
  const yawAfter = await page.evaluate(() => +window.__BH__.game.player.yaw.toFixed(3));
  check('右侧滑动转动视角', r.yaw0 !== yawAfter && yawAfter < r.yaw0, JSON.stringify({ yaw0: +r.yaw0.toFixed(3), yawAfter, lookDX: r.lookDX }));

  // 触屏切换武器按钮（主武器 / 副武器 / 近战三个携带槽位）
  const tapSlot = async (slot, pid) => {
    await page.evaluate(({ slot, pid }) => {
      const el = document.querySelector(`#mobile-weapon-bar button[data-slot="${slot}"]`);
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, buttons: 1 }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, buttons: 0 }));
    }, { slot, pid });
  };
  await tapSlot('secondary', 51);
  await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'pistol'; }, { timeout: 10000 });
  r = await page.evaluate(() => ({ weapon: window.__BH__.game.weaponId, vm: window.__BH__.vm.currentId, activeBtn: document.querySelector('#mobile-weapon-bar button.active')?.dataset.slot }));
  check('触屏武器栏切换副武器（P9 手枪）', r.weapon === 'pistol' && r.activeBtn === 'secondary', JSON.stringify(r));
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${outDir}/42_mobile_pistol.png` });

  // 切回主武器
  await tapSlot('primary', 52);
  await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'rifle'; }, { timeout: 10000 });
  r = await page.evaluate(() => ({
    weapon: window.__BH__.game.weaponId,
    activeBtn: document.querySelector('#mobile-weapon-bar button.active')?.dataset.slot,
    icons: document.querySelectorAll('#mobile-weapon-bar button svg.ticon').length,
    text: Array.from(document.querySelectorAll('#mobile-weapon-bar button')).map((b) => b.textContent.trim()).join(''),
  }));
  check('触屏武器栏切回主武器（主武器槽高亮，三槽位均为图标无文字）', r.weapon === 'rifle' && r.activeBtn === 'primary' && r.icons === 3 && r.text === '', JSON.stringify(r));
  await page.waitForTimeout(200);

  // 瞄准按钮按住
  await page.evaluate(() => {
    const el = document.getElementById('btn-ads');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 61, pointerType: 'touch', isPrimary: true, buttons: 1 }));
  });
  await page.waitForFunction(() => window.__BH__.vm.adsT > 0.9, { timeout: 8000 });
  await page.screenshot({ path: `${outDir}/43_mobile_ads.png` });
  await page.waitForTimeout(260);
  await page.evaluate(() => {
    const el = document.getElementById('btn-ads');
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 61, pointerType: 'touch', isPrimary: true, buttons: 0 }));
  });
  await page.waitForTimeout(200);
  r = await page.evaluate(() => ({ adsDown: window.__BH__.input.adsDown }));
  check('触屏瞄准按钮（按住/松开）', r.adsDown === false, JSON.stringify(r));

  // 检视 / 切刀 / 蹲伏 / 跳跃 / 换弹 / 战绩 / 暂停
  const tapBtn = async (id, pid) => page.evaluate(({ id, pid }) => {
    const el = document.getElementById(id);
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'touch', isPrimary: true, buttons: 0 }));
  }, { id, pid });
  await tapBtn('btn-inspect', 71);
  await page.waitForFunction(() => window.__BH__.vm.isInspecting, { timeout: 6000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${outDir}/44_mobile_inspect.png` });
  await tapBtn('btn-inspect', 72); // 取消检视
  await page.waitForFunction(() => !window.__BH__.vm.isInspecting, { timeout: 6000 });
  await tapBtn('btn-knife', 73);
  await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'knife'; }, { timeout: 8000 });
  await tapBtn('btn-crouch', 74);
  await page.waitForTimeout(180);
  const crouchOn = await page.evaluate(() => window.__BH__.game.player.crouch);
  await tapBtn('btn-crouch', 745);
  await page.waitForTimeout(180);
  await tapBtn('btn-jump', 75);
  await page.waitForTimeout(250);
  r = await page.evaluate(() => ({ weapon: window.__BH__.game.weaponId, crouch: window.__BH__.game.player.crouch, feetY: +window.__BH__.game.player.feetY.toFixed(2), crouchOn: null }));
  check('触屏检视 / 切刀 / 蹲伏 / 跳跃按钮', r.weapon === 'knife' && crouchOn === true && r.feetY > 0, JSON.stringify({ ...r, crouchOn }));
  await tapBtn('btn-score', 76);
  await page.waitForTimeout(300);
  r = await page.evaluate(() => ({ open: window.__BH__.game.scoreboardOpen, vis: !document.getElementById('scoreboard').classList.contains('hidden') }));
  await page.screenshot({ path: `${outDir}/45_mobile_scoreboard.png` });
  check('触屏战绩按钮', r.open && r.vis, JSON.stringify(r));
  await tapBtn('btn-score', 77);
  await tapBtn('btn-pause', 78);
  await page.waitForFunction(() => window.__BH__.state === 'paused', { timeout: 6000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/46_mobile_pause.png` });
  check('触屏暂停按钮', true);
  console.log('LANDSCAPE LOGS:', logs.join('\n') || '(none)');
  await ctx.close();
}

// ============ 竖屏手机 390x844 ============
{
  const { page, logs, ctx } = await newMobilePage({ width: 390, height: 844 });
  await page.screenshot({ path: `${outDir}/47_portrait_menu.png` });
  let r = await page.evaluate(() => ({ touch: window.__BH__.input.touchMode, rotateHint: getComputedStyle(document.getElementById('rotate-hint')).display }));
  check('竖屏触屏识别与横屏提示', r.touch && r.rotateHint !== 'none', JSON.stringify(r));
  await page.evaluate(() => window.__BH__.startMode('training'));
  await page.waitForFunction(() => window.__BH__.state === 'playing' && !window.__BH__.vm.isSwitching, { timeout: 10000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${outDir}/48_portrait_training.png` });
  r = await page.evaluate(() => {
    const ids = ['joystick', 'btn-fire', 'btn-ads', 'btn-knife', 'mobile-weapon-bar', 'btn-pause', 'btn-score'];
    const rects = {};
    ids.forEach((id) => { const el = document.getElementById(id); const rc = el.getBoundingClientRect(); rects[id] = [Math.round(rc.left), Math.round(rc.top), Math.round(rc.right), Math.round(rc.bottom)]; });
    return rects;
  });
  console.log('PORTRAIT RECTS', JSON.stringify(r));
  console.log('PORTRAIT LOGS:', logs.join('\n') || '(none)');
  await ctx.close();
}

console.log('\nSUMMARY', results.filter((x) => x.ok).length + '/' + results.length);
fs.writeFileSync('tools/shots/mobile_report.json', JSON.stringify(results, null, 2));
await browser.close();
