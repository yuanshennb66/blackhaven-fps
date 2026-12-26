// 回归测试：游戏内触屏按键布局调整（拖动位置、缩放大小、保存/取消/恢复默认、持久化、桌面端不受影响）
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

// ================= 手机端：游戏内布局调整全流程 =================
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ANDROID_UA });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
await page.addInitScript(initProbe);
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
await page.waitForTimeout(500);

// 1) 主菜单：触屏模式下「键位调整」按钮变为「按键布局」，点击进入布局编辑器
const menuLabel = await page.evaluate(() => ({ label: document.getElementById('btn-open-keybinds').textContent.trim(), touch: window.__BH__.input.touchMode }));
check('手机端主菜单：原「键位调整」按钮显示为「按键布局」', menuLabel.touch && menuLabel.label === '按键布局', JSON.stringify(menuLabel));
await page.locator('#btn-open-keybinds').tap();
await page.waitForTimeout(400);
const menuEdit = await page.evaluate(() => {
  const b = window.__BH__; const ed = document.getElementById('touch-layout-editor');
  const hud = document.getElementById('hud'); const menu = document.getElementById('menu');
  return {
    editing: b.ui.layoutEditing, editorVisible: !ed.classList.contains('hidden'), bodyCls: document.body.classList.contains('layout-editing'),
    hudVisible: !hud.classList.contains('hidden'), menuHidden: menu.classList.contains('hidden'),
    controls: document.querySelectorAll('#hud .layout-control').length,
    fireVisible: getComputedStyle(document.getElementById('btn-fire')).display,
    fs: window.__FS_CALLS.map((c) => c.type),
  };
});
check('主菜单进入布局调整：编辑层显示、HUD 触控控件可见且 13 个控件全部可拖拽', menuEdit.editing && menuEdit.editorVisible && menuEdit.bodyCls && menuEdit.hudVisible && menuEdit.menuHidden && menuEdit.controls === 13 && menuEdit.fireVisible !== 'none', JSON.stringify(menuEdit));
check('从主菜单进入布局调整时顺带请求全屏横屏', menuEdit.fs.includes('fullscreen') && menuEdit.fs.includes('lock'), JSON.stringify(menuEdit.fs));
// 取消返回主菜单
await page.locator('#tle-cancel').tap();
await page.waitForTimeout(350);
const afterCancelMenu = await page.evaluate(() => ({ editing: window.__BH__.ui.layoutEditing, menuHidden: document.getElementById('menu').classList.contains('hidden'), editorHidden: document.getElementById('touch-layout-editor').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden') }));
check('主菜单布局调整点击取消：回到主菜单且恢复原状', !afterCancelMenu.editing && !afterCancelMenu.menuHidden && afterCancelMenu.editorHidden && afterCancelMenu.hudHidden, JSON.stringify(afterCancelMenu));

// 2) 进入一打一对局 → 暂停 → 暂停菜单出现「按键布局调整」
await page.locator('#mode-cards .mode-card[data-mode="duel"]').tap();
await page.waitForTimeout(150);
await page.locator('#btn-deploy').tap();
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
await page.waitForTimeout(600);
await page.locator('#btn-pause').tap();
await page.waitForTimeout(300);
const pauseInfo = await page.evaluate(() => {
  const btn = document.getElementById('btn-pause-touchlayout');
  const cs = btn ? getComputedStyle(btn) : null;
  return { state: window.__BH__.state, exists: !!btn, display: cs ? cs.display : 'none', text: btn ? btn.textContent : '' };
});
check('对局暂停菜单：手机端显示「按键布局调整」入口', pauseInfo.state === 'paused' && pauseInfo.exists && pauseInfo.display !== 'none' && pauseInfo.text.includes('按键布局调整'), JSON.stringify(pauseInfo));
await page.locator('#btn-pause-touchlayout').tap();
await page.waitForTimeout(350);
const editInfo = await page.evaluate(() => {
  const b = window.__BH__;
  const fire = document.getElementById('btn-fire'); const r = fire.getBoundingClientRect();
  return {
    editing: b.ui.layoutEditing, pauseHidden: document.getElementById('pause').classList.contains('hidden'),
    state: b.state, fireRect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    selectedName: document.getElementById('tle-selected-name').textContent,
    sizeDownDisabled: document.getElementById('tle-size-down').disabled, sizeUpDisabled: document.getElementById('tle-size-up').disabled,
  };
});
check('暂停菜单进入布局调整：暂停面板隐藏、对局保持暂停、编辑工具条就绪', editInfo.editing && editInfo.pauseHidden && editInfo.state === 'paused' && editInfo.selectedName.includes('未选中') && editInfo.sizeDownDisabled && editInfo.sizeUpDisabled, JSON.stringify(editInfo));

// 3) 拖动「开火」按钮到新位置
const fireCenter = await page.evaluate(() => { const r = document.getElementById('btn-fire').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
const targetX = 420, targetY = 230;
await page.mouse.move(fireCenter.x, fireCenter.y);
await page.mouse.down();
await page.mouse.move(fireCenter.x - 40, fireCenter.y - 30, { steps: 3 });
await page.mouse.move(targetX, targetY, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(200);
const afterDrag = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire'); const r = fire.getBoundingClientRect();
  return {
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    entry: b.ui._editLayout.fire || null,
    selected: document.getElementById('tle-selected-name').textContent,
    selectedCls: fire.classList.contains('selected-control'),
  };
});
const draggedOk = Math.abs((afterDrag.rect[0] + afterDrag.rect[2] / 2) - targetX) < 4 && Math.abs((afterDrag.rect[1] + afterDrag.rect[3] / 2) - targetY) < 4 && afterDrag.entry && afterDrag.entry.x > 0.3 && afterDrag.entry.x < 0.7;
check('拖动「开火」按钮：按钮跟随手指移动到目标位置并选中高亮', draggedOk && afterDrag.selected.includes('开火') && afterDrag.selectedCls, JSON.stringify(afterDrag));

// 4) 选中「跳跃」按钮并放大两次（+20%）
const jumpCenter = await page.evaluate(() => { const r = document.getElementById('btn-jump').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
await page.mouse.move(jumpCenter.x, jumpCenter.y);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(120);
await page.locator('#tle-size-up').tap();
await page.locator('#tle-size-up').tap();
await page.waitForTimeout(150);
const afterSize = await page.evaluate(() => {
  const b = window.__BH__; const jump = document.getElementById('btn-jump'); const r = jump.getBoundingClientRect();
  return { entry: b.ui._editLayout.jump || null, rect: [Math.round(r.width), Math.round(r.height)], selected: document.getElementById('tle-selected-name').textContent };
});
check('选中「跳跃」并放大两次：尺寸变为 120%，工具条显示当前比例', afterSize.entry && afterSize.entry.s === 1.2 && afterSize.selected.includes('120%') && afterSize.rect[0] > jumpCenter.w + 2, JSON.stringify(afterSize));

// 5) 保存布局 → 回到暂停面板，布局生效并写入 localStorage
await page.locator('#tle-save').tap();
await page.waitForTimeout(350);
const afterSave = await page.evaluate(() => {
  const b = window.__BH__;
  const fire = document.getElementById('btn-fire').getBoundingClientRect();
  const jump = document.getElementById('btn-jump').getBoundingClientRect();
  let stored = null; try { stored = JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}'); } catch (e) { /* ignore */ }
  return {
    editing: b.ui.layoutEditing, pauseVisible: !document.getElementById('pause').classList.contains('hidden'),
    fire: [Math.round(fire.left + fire.width / 2), Math.round(fire.top + fire.height / 2)],
    jumpW: Math.round(jump.width), settingsLayout: b.settings.touchLayout, storedLayout: stored && stored.touchLayout,
    selectedCls: document.querySelectorAll('.selected-control').length, layoutCls: document.querySelectorAll('.layout-control').length,
  };
});
const saveOk = !afterSave.editing && afterSave.pauseVisible && Math.abs(afterSave.fire[0] - targetX) < 4 && Math.abs(afterSave.fire[1] - targetY) < 4 && afterSave.settingsLayout.fire && afterSave.settingsLayout.jump.s === 1.2 && afterSave.storedLayout && afterSave.storedLayout.fire && afterSave.storedLayout.jump.s === 1.2 && afterSave.selectedCls === 0 && afterSave.layoutCls === 0;
check('点击保存布局：退出编辑回到暂停面板，位置/缩放生效并写入本地设置', saveOk, JSON.stringify(afterSave));

// 6) 继续战斗后布局仍生效，按钮可正常开火
await page.locator('#pause [data-action="resume"]').tap();
await page.waitForFunction(() => window.__BH__.state === 'playing', null, { timeout: 8000 });
await page.waitForTimeout(400);
const resumeState = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire').getBoundingClientRect();
  return { state: b.state, fire: [Math.round(fire.left + fire.width / 2), Math.round(fire.top + fire.height / 2)], mag: b.game.ammo[b.game.weaponId]?.mag };
});
const fireTap = page.locator('#btn-fire');
await fireTap.tap();
await page.waitForTimeout(250);
const fired = await page.evaluate(() => { const b = window.__BH__; return { shots: b.game.stats?.shots || 0, mag: b.game.ammo[b.game.weaponId]?.mag }; });
check('继续对局：自定义位置保留且新位置的「开火」按钮可正常开火', resumeState.state === 'playing' && Math.abs(resumeState.fire[0] - targetX) < 4 && Math.abs(resumeState.fire[1] - targetY) < 4 && fired.mag < resumeState.mag, JSON.stringify({ resumeState, fired }));

// 7) 刷新页面后布局持久化（重新进入对局仍生效）
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
await page.waitForTimeout(500);
await page.locator('#mode-cards .mode-card[data-mode="duel"]').tap();
await page.waitForTimeout(150);
await page.locator('#btn-deploy').tap();
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
await page.waitForTimeout(500);
const afterReload = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire').getBoundingClientRect(); const jump = document.getElementById('btn-jump').getBoundingClientRect();
  return { fire: [Math.round(fire.left + fire.width / 2), Math.round(fire.top + fire.height / 2)], jumpW: Math.round(jump.width), layout: b.settings.touchLayout };
});
check('刷新页面后布局仍然生效（位置与 120% 尺寸保留）', Math.abs(afterReload.fire[0] - targetX) < 4 && Math.abs(afterReload.fire[1] - targetY) < 4 && afterReload.layout.jump.s === 1.2 && afterReload.jumpW >= 54, JSON.stringify(afterReload));

// 8) 恢复默认：进入编辑器 → 恢复默认 → 保存 → 按钮回到默认布局
await page.locator('#btn-pause').tap();
await page.waitForTimeout(300);
await page.locator('#btn-pause-touchlayout').tap();
await page.waitForTimeout(350);
await page.locator('#tle-reset').tap();
await page.waitForTimeout(200);
await page.locator('#tle-save').tap();
await page.waitForTimeout(300);
const afterReset = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire'); const jump = document.getElementById('btn-jump');
  const fr = fire.getBoundingClientRect();
  let stored = null; try { stored = JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}'); } catch (e) { /* ignore */ }
  return { layout: b.settings.touchLayout, stored: stored && stored.touchLayout, fireLeftInline: fire.style.left, fireTopInline: fire.style.top, jumpScale: jump.style.scale, fire: [Math.round(fr.left + fr.width / 2), Math.round(fr.top + fr.height / 2)] };
});
check('恢复默认并保存：清空自定义布局，按钮回到默认位置与原始尺寸', Object.keys(afterReset.layout).length === 0 && afterReset.stored && Object.keys(afterReset.stored).length === 0 && afterReset.fireLeftInline === '' && afterReset.fireTopInline === '' && afterReset.jumpScale === '' && afterReset.fire[0] > 700, JSON.stringify(afterReset));

// 9) 取消编辑：拖动后点取消不会改动已保存布局
await page.locator('#btn-pause-touchlayout').tap();
await page.waitForTimeout(350);
const fc = await page.evaluate(() => { const r = document.getElementById('btn-fire').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(fc.x, fc.y);
await page.mouse.down();
await page.mouse.move(300, 150, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(150);
await page.locator('#tle-cancel').tap();
await page.waitForTimeout(300);
const afterCancel = await page.evaluate(() => {
  const b = window.__BH__; const fr = document.getElementById('btn-fire').getBoundingClientRect();
  return { layout: b.settings.touchLayout, fire: [Math.round(fr.left + fr.width / 2), Math.round(fr.top + fr.height / 2)], pauseVisible: !document.getElementById('pause').classList.contains('hidden') };
});
check('编辑后点击取消：丢弃未保存改动并恢复原布局', Object.keys(afterCancel.layout).length === 0 && afterCancel.fire[0] > 700 && afterCancel.pauseVisible, JSON.stringify(afterCancel));

// 9.5) 局内武器信息卡缩小（减少挡视野）
const card = await page.evaluate(() => {
  const el = document.querySelector('.weapon-main'); const r = el.getBoundingClientRect();
  const sub = document.querySelector('.weapon-sub');
  return { w: Math.round(r.width), h: Math.round(r.height), subDisplay: getComputedStyle(sub).display, ammoSize: parseFloat(getComputedStyle(document.getElementById('hud-ammo')).fontSize) };
});
check('触屏端武器信息卡已缩小（宽度 ≤ 200、高度 ≤ 62、隐藏小字口径行）', card.w <= 200 && card.h <= 62 && card.subDisplay === 'none' && card.ammoSize <= 20, JSON.stringify(card));

// 10) 放大上限提升到 200%，并支持调整透明度（20%~100%）
await page.locator('#btn-pause-touchlayout').tap();
await page.waitForTimeout(350);
const fc2 = await page.evaluate(() => { const r = document.getElementById('btn-fire').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(fc2.x, fc2.y);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(120);
for (let i = 0; i < 10; i++) await page.locator('#tle-size-up').tap();
await page.waitForTimeout(150);
const bigInfo = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire'); const r = fire.getBoundingClientRect();
  return { s: b.ui._editLayout.fire?.s, selected: document.getElementById('tle-selected-name').textContent, upDisabled: document.getElementById('tle-size-up').disabled, w: Math.round(r.width) };
});
check('布局调整放大上限提升：可放大到 200% 并到达上限后禁用放大', bigInfo.s === 2 && bigInfo.selected.includes('200%') && bigInfo.upDisabled === true && bigInfo.w >= 155, JSON.stringify(bigInfo));
await page.evaluate(() => { const el = document.getElementById('tle-opacity'); el.value = '40'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(150);
const opInfo = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire');
  return { o: b.ui._editLayout.fire?.o, opacity: fire.style.opacity, slider: document.getElementById('tle-opacity').value, label: document.getElementById('tle-opacity-val').textContent, computed: getComputedStyle(fire).opacity };
});
check('布局调整新增透明度：拖动滑块可把选中按钮调为 40% 透明并实时预览', opInfo.o === 0.4 && opInfo.opacity === '0.4' && opInfo.computed === '0.4' && opInfo.slider === '40' && opInfo.label === '40%', JSON.stringify(opInfo));
await page.locator('#tle-save').tap();
await page.waitForTimeout(300);
const savedBig = await page.evaluate(() => {
  const b = window.__BH__; const fire = document.getElementById('btn-fire'); const r = fire.getBoundingClientRect();
  let stored = null; try { stored = JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}'); } catch (e) { /* ignore */ }
  return { layout: b.settings.touchLayout.fire, stored: stored?.touchLayout?.fire, opacity: fire.style.opacity, w: Math.round(r.width) };
});
check('保存 200% 尺寸与 40% 透明度：退出编辑后生效并写入本地设置', savedBig.layout && savedBig.layout.s === 2 && savedBig.layout.o === 0.4 && savedBig.stored && savedBig.stored.s === 2 && savedBig.stored.o === 0.4 && savedBig.opacity === '0.4' && savedBig.w >= 155, JSON.stringify(savedBig));
// 恢复默认并保存，便于后续截图
await page.locator('#btn-pause-touchlayout').tap();
await page.waitForTimeout(350);
await page.locator('#tle-reset').tap();
await page.waitForTimeout(150);
await page.locator('#tle-save').tap();
await page.waitForTimeout(250);
const afterBigReset = await page.evaluate(() => { const fire = document.getElementById('btn-fire'); return { opacity: fire.style.opacity, scale: fire.style.scale, layout: window.__BH__.settings.touchLayout }; });
check('恢复默认同时清除透明度与放大设置', Object.keys(afterBigReset.layout).length === 0 && afterBigReset.opacity === '' && afterBigReset.scale === '', JSON.stringify(afterBigReset));

check('手机端布局调整全程无页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));
await page.screenshot({ path: 'tools/shots/150_touch_layout.png' });
await ctx.close();

// ================= 桌面端：仍保持键鼠键位调整入口，暂停菜单不显示触屏布局按钮 =================
{
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dpage = await dctx.newPage();
  await dpage.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await dpage.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
  await dpage.waitForTimeout(400);
  const d = await dpage.evaluate(() => ({
    label: document.getElementById('btn-open-keybinds').textContent.trim(),
    pauseBtnDisplay: getComputedStyle(document.getElementById('btn-pause-touchlayout')).display,
    touch: window.__BH__.input.touchMode,
  }));
  check('桌面端：「键位调整」仍打开键鼠键位绑定，暂停菜单不显示触屏布局按钮', !d.touch && d.label === '键位调整' && d.pauseBtnDisplay === 'none', JSON.stringify(d));
  await dpage.click('#btn-open-keybinds');
  await dpage.waitForTimeout(400);
  const kb = await dpage.evaluate(() => ({ modalOpen: !document.getElementById('settings-modal').classList.contains('hidden'), kbRows: document.querySelectorAll('#keybind-list .kb-row').length }));
  check('桌面端键位调整：仍打开设置中的键位绑定列表（20 项）', kb.modalOpen && kb.kbRows >= 20, JSON.stringify(kb));
  await dctx.close();
}

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== TOUCH LAYOUT RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
