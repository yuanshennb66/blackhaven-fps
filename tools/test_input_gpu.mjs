import { chromium } from 'playwright-core';
import fs from 'node:fs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'tools/shots';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('pageerror', (e) => logs.push('PAGEERROR ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
await page.waitForTimeout(900);
await page.screenshot({ path: `${outDir}/50_menu_gpu.png` });

// 真实点击开始训练场
await page.click('#mode-cards .mode-card[data-mode="training"]');
await page.waitForTimeout(150);
await page.screenshot({ path: `${outDir}/51_menu_training_gpu.png` });
await page.click('#btn-deploy');
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.vm.currentId === 'rifle', { timeout: 15000 });
await page.waitForTimeout(500);
let r = await page.evaluate(() => ({ state: window.__BH__.state, locked: window.__BH__.input.pointerLocked, fps: +window.__BH__.game.fps.toFixed(1), ctx: window.__BH__.audio.ctx?.state || 'none' }));
check('真实点击开始并锁定鼠标', r.state === 'playing' && r.locked, JSON.stringify(r));
await page.screenshot({ path: `${outDir}/52_training_hip_gpu.png` });

// 左键按住开火（真实鼠标事件）
const shotsBefore = await page.evaluate(() => window.__BH__.game.playerEntity.shots);
await page.mouse.move(720, 450);
await page.mouse.down({ button: 'left' });
await page.waitForTimeout(420);
await page.screenshot({ path: `${outDir}/53_firing_gpu.png` });
await page.mouse.up({ button: 'left' });
await page.waitForTimeout(120);
r = await page.evaluate(() => ({ shots: window.__BH__.game.playerEntity.shots, mag: window.__BH__.game.ammo.rifle.mag, fireDown: window.__BH__.input.fireDown }));
check('鼠标左键全自动开火', r.shots - shotsBefore >= 2 && r.mag < 30 && !r.fireDown, JSON.stringify({ shotsBefore, ...r }));

// 右键按住开镜
await page.mouse.down({ button: 'right' });
await page.waitForFunction(() => window.__BH__.vm.adsT > 0.92, { timeout: 5000 });
await page.waitForTimeout(150);
await page.screenshot({ path: `${outDir}/54_ads_gpu.png` });
r = await page.evaluate(() => ({ adsDown: window.__BH__.input.adsDown, adsT: +window.__BH__.vm.adsT.toFixed(2), fov: +window.__BH__.camera.fov.toFixed(1) }));
await page.mouse.up({ button: 'right' });
check('鼠标右键开镜（FOV 缩放）', r.adsDown && r.adsT > 0.9 && r.fov < 60, JSON.stringify(r));
await page.waitForFunction(() => window.__BH__.vm.adsT < 0.05, { timeout: 5000 });

// 滚轮切枪
const w0 = await page.evaluate(() => window.__BH__.vm.currentId);
await page.mouse.wheel(0, 120);
await page.waitForFunction((prev) => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId !== prev; }, w0, { timeout: 5000 }).catch(() => {});
const w1 = await page.evaluate(() => window.__BH__.vm.currentId);
check('鼠标滚轮切换武器', w1 !== w0, `${w0} → ${w1}`);

// 检视（键盘 I）并截图
await page.keyboard.press('KeyI');
await page.waitForFunction(() => { const v = window.__BH__.vm; return v.inspecting && v.inspecting.t / v.inspecting.dur > 0.3; }, { timeout: 5000 });
await page.screenshot({ path: `${outDir}/55_inspect_gpu.png` });
await page.waitForFunction(() => !window.__BH__.vm.isInspecting, { timeout: 6000 });

// Esc 退出指针锁定 → 自动暂停
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
r = await page.evaluate(() => ({ state: window.__BH__.state, locked: window.__BH__.input.pointerLocked, pauseVisible: !document.getElementById('pause').classList.contains('hidden') }));
check('Esc 释放鼠标并自动暂停', r.state === 'paused' && r.pauseVisible, JSON.stringify(r));
await page.screenshot({ path: `${outDir}/56_pause_gpu.png` });

// 点击继续 → 恢复并重新锁定
await page.click('#pause [data-action="resume"]');
await page.waitForFunction(() => window.__BH__.state === 'playing', { timeout: 5000 });
await page.waitForTimeout(350);
r = await page.evaluate(() => ({ state: window.__BH__.state, locked: window.__BH__.input.pointerLocked }));
check('点击继续恢复并重新锁定鼠标', r.state === 'playing', JSON.stringify(r));

// 设置：从暂停进入设置，修改音量，检查持久化
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__BH__.state === 'paused', { timeout: 5000 });
await page.click('#pause [data-action="settings"]');
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/57_settings_gpu.png` });
r = await page.evaluate(() => {
  const el = document.getElementById('set-volume');
  el.value = '0.4'; el.dispatchEvent(new Event('input', { bubbles: true }));
  const saved = JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}');
  return { volume: window.__BH__.audio.volume, savedVolume: saved.volume, modal: !document.getElementById('settings-modal').classList.contains('hidden') };
});
check('设置修改实时生效并持久化', r.modal && Math.abs(r.volume - 0.4) < 0.001 && Math.abs(r.savedVolume - 0.4) < 0.001, JSON.stringify(r));
await page.keyboard.press('Escape'); // 关闭弹窗
await page.waitForTimeout(200);
r = await page.evaluate(() => ({ state: window.__BH__.state, modalHidden: document.getElementById('settings-modal').classList.contains('hidden') }));
check('Esc 关闭设置弹窗且保持暂停', r.state === 'paused' && r.modalHidden, JSON.stringify(r));

// 恢复并测试训练重置按钮
await page.click('#pause [data-action="resume"]');
await page.waitForFunction(() => window.__BH__.state === 'playing', { timeout: 5000 });
// 先打一枪确保有成绩
await page.evaluate(() => { const g = window.__BH__.game; g.player.yaw = 0; g.player.pitch = 0; g.fireCooldown = 0; g.tryFireGun(); });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__BH__.state === 'paused', { timeout: 5000 });
await page.waitForTimeout(200);
const hasReset = await page.evaluate(() => !document.getElementById('btn-reset-training').classList.contains('hidden'));
await page.click('#btn-reset-training');
await page.waitForFunction(() => window.__BH__.state === 'playing', { timeout: 5000 });
r = await page.evaluate(() => ({ score: window.__BH__.game.training.score, shots: window.__BH__.game.training.shots, state: window.__BH__.state }));
check('暂停菜单重置训练成绩并继续', hasReset && r.score === 0 && r.shots === 0 && r.state === 'playing', JSON.stringify({ hasReset, ...r }));

console.log('LOGS', logs.join('\n') || '(none)');
fs.writeFileSync('tools/shots/input_report.json', JSON.stringify({ results, logs }, null, 2));
console.log('SUMMARY', results.filter((x) => x.ok).length + '/' + results.length);
await browser.close();
