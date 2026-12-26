// 军械库与键位：19 件武器预览/模型、3 槽位切枪、键位重绑定（冲突互换/持久化/恢复默认）、近战武器截图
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
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 30000 });
await page.waitForTimeout(500);
const ev = (fn, arg) => page.evaluate(fn, arg);

// ============ 1. 全部 19 件武器：模型加载 + 军械库预览图 ============
const ids = await ev(() => {
  const b = window.__BH__;
  return Array.from(new Set([...Object.keys(b.vm.models)])).sort();
});
check('19 件武器 GLB 全部加载到视图模型', ids.length === 19, ids.join(','));

const previews = await ev(async () => {
  const b = window.__BH__;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  for (const slot of ['primary', 'secondary', 'melee']) {
    document.querySelector(`#loadout-slots button[data-slot="${slot}"]`).click();
    await wait(60);
    const chips = Array.from(document.querySelectorAll('#loadout-tabs button')).map((x) => x.dataset.weapon);
    for (const id of chips) {
      document.querySelector(`#loadout-tabs button[data-weapon="${id}"]`).click();
      await wait(130);
      const img = document.getElementById('loadout-img');
      if (!img.complete || !img.naturalWidth) await new Promise((r) => { img.onload = r; img.onerror = r; setTimeout(r, 1500); });
      out.push({ id, name: document.getElementById('loadout-name')?.textContent, w: img.naturalWidth, h: img.naturalHeight, src: img.getAttribute('src') });
    }
  }
  return out;
});
check('军械库 19 件武器芯片与预览图全部可用', previews.length === 19 && previews.every((p) => p.w > 0 && p.src === `./assets/ui/weapon_${p.id}.png`), `count=${previews.length} failed=${previews.filter((p) => !p.w).map((p) => p.id).join(',')}`);
const meleeInfo = await ev(() => {
  const b = window.__BH__;
  const out = {};
  for (const id of ['knife', 'dagger', 'butterfly', 'karambit', 'talon', 'katana']) {
    const w = b.game ? null : null;
    const chip = document.querySelector(`#loadout-tabs button[data-weapon="${id}"]`);
    out[id] = !!chip;
  }
  return out;
});
check('近战芯片包含 6 种刀具', Object.values(meleeInfo).every(Boolean));

// 恢复默认配装（rifle / pistol / knife），避免影响后续截图
await ev(() => {
  const b = window.__BH__;
  document.querySelector('#loadout-slots button[data-slot="primary"]').click();
  document.querySelector('#loadout-tabs button[data-weapon="rifle"]').click();
  document.querySelector('#loadout-slots button[data-slot="secondary"]').click();
  document.querySelector('#loadout-tabs button[data-weapon="pistol"]').click();
  document.querySelector('#loadout-slots button[data-slot="melee"]').click();
  document.querySelector('#loadout-tabs button[data-weapon="knife"]').click();
});
await page.waitForTimeout(150);

// ============ 2. 键位调整：重绑定 / 冲突互换 / 持久化 / 恢复默认 ============
await ev(() => { window.__BH__.ui.openModal('settings'); });
await page.waitForTimeout(300);
const kbRows = await ev(() => document.querySelectorAll('#keybind-list .kb-btn').length);
check('键位调整面板列出 20 个可自定义动作', kbRows === 20, `rows=${kbRows}`);

await page.click('#keybind-list .kb-btn[data-action="forward"]');
await page.waitForTimeout(120);
const capturing = await ev(() => document.querySelector('#keybind-list .kb-btn[data-action="forward"]').classList.contains('capturing'));
await page.keyboard.press('KeyT');
await page.waitForTimeout(200);
let kb = await ev(() => {
  const b = window.__BH__;
  return { forward: b.settings.keybinds.forward, text: document.querySelector('#keybind-list .kb-btn[data-action="forward"]')?.textContent, stored: JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}').keybinds?.forward, hud: document.getElementById('key-hints')?.textContent || '' };
});
check('点击动作后按下新键完成重绑定（前进 W → T）', capturing && kb.forward === 'KeyT' && kb.text === 'T', JSON.stringify({ forward: kb.forward, text: kb.text }));

// 冲突互换：把「后退 S」也绑定到 T → 前进应变为 S
await page.click('#keybind-list .kb-btn[data-action="back"]');
await page.waitForTimeout(100);
await page.keyboard.press('KeyT');
await page.waitForTimeout(200);
kb = await ev(() => {
  const b = window.__BH__;
  return { forward: b.settings.keybinds.forward, back: b.settings.keybinds.back, hint: document.getElementById('keybind-hint')?.textContent };
});
check('键位冲突自动互换（后退绑定 T → 前进自动变为 S）', kb.forward === 'KeyS' && kb.back === 'KeyT', JSON.stringify(kb));

// 实际生效：重绑定后按 S 能向前移动
const move = await ev(async () => {
  const b = window.__BH__;
  b.ui.closeAllModals();
  b.startMode('training');
  await new Promise((r) => setTimeout(r, 500));
  const g = b.game; const z0 = g.player.pos.z;
  b.input.keys.add('KeyS');
  await new Promise((r) => setTimeout(r, 450));
  b.input.keys.delete('KeyS');
  return { dz: +(z0 - g.player.pos.z).toFixed(2), forward: b.settings.keybinds.forward };
});
check('重绑定后的键位在对局中生效（按 S 前进）', move.forward === 'KeyS' && move.dz > 0.4, JSON.stringify(move));

// 恢复默认键位
await ev(() => { const b = window.__BH__; b.game.enterMenu(); b.ui.openModal('settings'); });
await page.waitForTimeout(350);
await ev(() => document.getElementById('btn-reset-keys').click());
await page.waitForTimeout(250);
kb = await ev(() => {
  const b = window.__BH__;
  return { forward: b.settings.keybinds.forward, back: b.settings.keybinds.back, stored: JSON.parse(localStorage.getItem('blackhaven_settings_v1') || '{}').keybinds?.forward, hint: document.getElementById('keybind-hint')?.textContent };
});
check('恢复默认键位（前进 W / 后退 S）并持久化', kb.forward === 'KeyW' && kb.back === 'KeyS' && kb.stored === 'KeyW', JSON.stringify(kb));
await page.waitForTimeout(150);
await page.screenshot({ path: `${SHOTS}/71_settings_keybinds.png` });
await ev(() => window.__BH__.ui.closeAllModals());

// ============ 3. 3 槽位键盘切枪 + 滚轮循环 ============
await ev(() => window.__BH__.startMode('training'));
await page.waitForFunction(() => window.__BH__.state === 'playing', { timeout: 10000 });
await page.waitForTimeout(400);
await page.keyboard.press('Digit2');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'pistol'; }, { timeout: 8000 });
await page.keyboard.press('Digit3');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'knife'; }, { timeout: 8000 });
await page.keyboard.press('Digit1');
await page.waitForFunction(() => { const v = window.__BH__.vm; return !v.isSwitching && v.currentId === 'rifle'; }, { timeout: 8000 });
const slotKeys = await ev(() => ({ weapon: window.__BH__.game.weaponId, vm: window.__BH__.vm.currentId, ammoKeys: Object.keys(window.__BH__.game.ammo).sort() }));
check('键盘 2/3/1 切换副武器 → 近战 → 主武器，仅 3 件携带', slotKeys.weapon === 'rifle' && slotKeys.ammoKeys.length === 3 && slotKeys.ammoKeys.includes('rifle') && slotKeys.ammoKeys.includes('pistol') && slotKeys.ammoKeys.includes('knife'), JSON.stringify(slotKeys));

// ============ 4. 5 把新近战武器实机截图（腰射视角） ============
for (const id of ['dagger', 'butterfly', 'karambit', 'talon', 'katana']) {
  await ev((wid) => {
    const b = window.__BH__; const g = b.game;
    g.loadout.melee = wid; g._giveAmmo(wid);
    g.vm.equip(wid, { instant: true }); g.weaponId = wid; g.vm.isSwitching = false; g.vm.isReloading = false; g.vm.isInspecting = false;
    g.player.pos.set(0, 0, 67); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = -0.02;
  }, id);
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SHOTS}/w_hip_${id}.png` });
}
const newMelee = await ev(() => {
  const b = window.__BH__;
  return ['dagger', 'butterfly', 'karambit', 'talon', 'katana'].every((id) => !!b.vm.models[id]);
});
check('5 把新近战武器均可在实机中装备显示', newMelee);

check('无控制台错误 / 页面异常', errs.length === 0, errs.slice(0, 3).join(' | '));
await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== ARSENAL RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
