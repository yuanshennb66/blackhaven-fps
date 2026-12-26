import {
  WEAPONS, WEAPON_BY_ID, WEAPONS_BY_SLOT, LOADOUT_SLOTS, LOADOUT_SLOT_ORDER, DEFAULT_LOADOUT,
  WEAPON_CATEGORIES, MODES, MODE_ORDER, DEFAULT_SETTINGS, DEFAULT_KEYBINDS, KEY_ACTIONS, KEY_GROUPS, KEY_ACTION_LABEL,
  THROWABLES, THROWABLE_ORDER, ARMOR_ITEMS, WEAPON_PRICES, ATTACK_CONFIG, ARENA_HALF,
} from './config.js';
import { clamp, formatTime, formatNum, formatKey } from './utils.js';

const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');

// 可自定义位置的触屏控件清单（游戏内「按键布局调整」）
const TOUCH_CONTROLS = [
  { id: 'joystick', label: '移动摇杆', sel: '#joystick' },
  { id: 'fire', label: '开火', sel: '#btn-fire' },
  { id: 'ads', label: '瞄准', sel: '#btn-ads' },
  { id: 'jump', label: '跳跃', sel: '#btn-jump' },
  { id: 'crouch', label: '下蹲 / 滑铲', sel: '#btn-crouch' },
  { id: 'reload', label: '换弹', sel: '#btn-reload' },
  { id: 'inspect', label: '检视', sel: '#btn-inspect' },
  { id: 'knife', label: '切刀', sel: '#btn-knife' },
  { id: 'throw', label: '投掷', sel: '#btn-throw' },
  { id: 'shop', label: '商店', sel: '#btn-shop' },
  { id: 'score', label: '战绩', sel: '#btn-score' },
  { id: 'pause', label: '暂停', sel: '#btn-pause' },
  { id: 'weapons', label: '武器栏', sel: '#mobile-weapon-bar' },
];
const TOUCH_LAYOUT_MIN_SCALE = 0.7;
const TOUCH_LAYOUT_MAX_SCALE = 2.0;
const TOUCH_LAYOUT_MIN_OPACITY = 0.2;

export class UI {
  constructor(audio, callbacks = {}) {
    this.audio = audio;
    this.callbacks = callbacks;
    this.settings = { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS }, loadout: { ...DEFAULT_LOADOUT } };
    this.selectedMode = 'ffa';
    this.selectedSlot = 'primary';
    this.selectedWeapon = 'rifle';
    this.previewBySlot = { ...DEFAULT_LOADOUT };
    this.capturingAction = null;
    this._onCaptureKey = this._onCaptureKey.bind(this);
    this._onCaptureMouse = this._onCaptureMouse.bind(this);
    this.touchMode = false;
    this.scoreboardOpen = false;
    this.ktUntil = 0;
    this.scoreSig = '';
    this.lastHud = {};
    this.minimapBg = null;
    this.minimapHalf = ARENA_HALF;
    this.worldRef = null;
    this._scopeSig = '';
    this.respawnAttack = false;
    this.game = null;
    // 触屏按键布局编辑状态
    this.layoutEditing = false;
    this._layoutFrom = null;
    this._editLayout = {};
    this._drag = null;
    this._selectedControl = null;
    this._onLayoutPointerDown = this._onLayoutPointerDown.bind(this);
    this._onLayoutPointerMove = this._onLayoutPointerMove.bind(this);
    this._onLayoutPointerUp = this._onLayoutPointerUp.bind(this);
    this._bind();
    this.setSettings(this.settings);
    this.selectMode('ffa', false);
    this.selectSlotPreview('primary', false);
  }

  // ================= 初始化与绑定 =================
  _bind() {
    // 模式选择
    document.querySelectorAll('#mode-cards .mode-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.playUi();
        this.selectMode(btn.dataset.mode, true);
      });
    });
    // 军械库：槽位标签（主武器 / 副武器 / 近战）+ 槽位内武器选择
    document.querySelectorAll('#loadout-slots button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.playUi();
        this.selectSlotPreview(btn.dataset.slot, true);
      });
    });
    $('loadout-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-weapon]');
      if (!btn) return;
      this.audio?.playUi();
      this.selectWeaponPreview(btn.dataset.weapon, true);
    });
    // 商店：点击商品卡片购买
    $('shop-body')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.shop-item[data-kind]');
      if (!btn || btn.classList.contains('disabled')) return;
      const res = this.callbacks.onShopBuy?.(btn.dataset.kind, btn.dataset.id);
      if (res && res.ok) this.audio?.playBuy?.();
      else {
        this.audio?.playDeny?.();
        const hint = $('shop-hint');
        if (hint && res && res.msg) hint.textContent = res.msg;
      }
    });
    // 键位调整
    $('keybind-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.kb-btn[data-action]');
      if (!btn) return;
      this.audio?.playUi();
      this.startCapture(btn.dataset.action);
    });
    $('btn-reset-keys')?.addEventListener('click', () => {
      this.audio?.playUi();
      this.resetKeybinds();
    });
    $('btn-deploy')?.addEventListener('click', () => {
      this.audio?.playUi();
      this.callbacks.onDeploy?.(this.selectedMode);
    });
    $('btn-open-settings')?.addEventListener('click', () => {
      this.audio?.playUi();
      this.openModal('settings');
    });
    // 主菜单「键位调整」：触屏模式下进入游戏内按键布局调整，键鼠模式打开键位绑定设置
    $('btn-open-keybinds')?.addEventListener('click', () => {
      this.audio?.playUi();
      if (this.touchMode) this.callbacks.onOpenTouchLayout?.();
      else this.openKeybinds();
    });
    // 触控按键布局编辑器按钮
    $('tle-reset')?.addEventListener('click', () => { this.audio?.playUi(); this.resetTouchLayoutEdit(); });
    $('tle-save')?.addEventListener('click', () => { this.audio?.playUi(); this.saveTouchLayoutEdit(); });
    $('tle-cancel')?.addEventListener('click', () => { this.audio?.playUi(); this.cancelTouchLayoutEdit(); });
    $('tle-size-down')?.addEventListener('click', () => { this.audio?.playUi(); this.adjustSelectedSize(-0.1); });
    $('tle-size-up')?.addEventListener('click', () => { this.audio?.playUi(); this.adjustSelectedSize(0.1); });
    $('tle-opacity')?.addEventListener('input', (e) => {
      this.setSelectedOpacity(parseFloat(e.target.value) / 100);
    });
    $('btn-open-controls')?.addEventListener('click', () => {
      this.audio?.playUi();
      this.openModal('controls');
    });
    // 弹窗关闭
    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => {
        if (el.dataset.close === 'shop') {
          this.audio?.playUi();
          if (this.game?.closeShop) this.game.closeShop();
          else this.hideShop();
          return;
        }
        this.closeModal(el.dataset.close);
      });
    });
    // 暂停按钮
    document.querySelectorAll('#pause [data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio?.playUi();
        const a = btn.dataset.action;
        if (a === 'resume') this.callbacks.onResume?.();
        else if (a === 'restart') this.callbacks.onRestart?.();
        else if (a === 'menu') this.callbacks.onToMenu?.();
        else if (a === 'settings') this.openModal('settings');
        else if (a === 'touchlayout') this.callbacks.onOpenTouchLayout?.();
        else if (a === 'resettraining') this.callbacks.onResetTraining?.();
        else if (a === 'endtraining') this.callbacks.onEndTraining?.();
      });
    });
    // 结算按钮
    $('results-content')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      this.audio?.playUi();
      if (btn.dataset.action === 'again') this.callbacks.onRestart?.();
      else if (btn.dataset.action === 'menu') this.callbacks.onToMenu?.();
    });
    // 设置项
    const bindRange = (id, key, fmt) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        this.settings[key] = parseFloat(el.value);
        const out = $(`${id}-val`);
        if (out) out.textContent = fmt(this.settings[key]);
        this.callbacks.onSettingsChange?.({ ...this.settings });
      });
    };
    bindRange('set-sens', 'sensitivity', (v) => v.toFixed(2));
    bindRange('set-touch-sens', 'touchSensitivity', (v) => v.toFixed(2));
    bindRange('set-volume', 'volume', (v) => `${Math.round(v * 100)}%`);
    $('set-quality')?.addEventListener('change', (e) => {
      this.settings.quality = e.target.value;
      this.callbacks.onSettingsChange?.({ ...this.settings });
    });
    $('set-touch-mode')?.addEventListener('change', (e) => {
      this.settings.touchMode = e.target.value;
      this.callbacks.onSettingsChange?.({ ...this.settings });
    });
    $('set-ads-swipe')?.addEventListener('change', (e) => {
      this.settings.adsSwipe = e.target.checked;
      this.callbacks.onSettingsChange?.({ ...this.settings });
    });
    $('set-fps')?.addEventListener('change', (e) => {
      this.settings.showFps = e.target.checked;
      this.callbacks.onSettingsChange?.({ ...this.settings });
    });
    // 菜单触屏提示
    window.addEventListener('touchstart', () => {
      if (this.settings.touchMode === 'auto' && !this.touchMode) this.callbacks.onTouchDetected?.();
    }, { passive: true, once: true });
  }

  setSettings(s) {
    const incoming = { ...(s || {}) };
    if (incoming.keybinds) incoming.keybinds = { ...DEFAULT_KEYBINDS, ...incoming.keybinds };
    if (incoming.loadout) incoming.loadout = { ...DEFAULT_LOADOUT, ...incoming.loadout };
    this.settings = { ...this.settings, ...incoming };
    if (!this.settings.keybinds) this.settings.keybinds = { ...DEFAULT_KEYBINDS };
    if (!this.settings.loadout) this.settings.loadout = { ...DEFAULT_LOADOUT };
    if (!this.settings.touchLayout || typeof this.settings.touchLayout !== 'object') this.settings.touchLayout = {};
    for (const slot of LOADOUT_SLOT_ORDER) {
      if (!this.previewBySlot[slot]) this.previewBySlot[slot] = this.settings.loadout[slot];
    }
    this._refreshLoadoutSlotLabels();
    const set = (id, v) => { const el = $(id); if (el) el.value = v; };
    const txt = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('set-sens', this.settings.sensitivity);
    set('set-touch-sens', this.settings.touchSensitivity);
    set('set-volume', this.settings.volume);
    set('set-quality', this.settings.quality);
    set('set-touch-mode', this.settings.touchMode);
    const fpsEl = $('set-fps');
    if (fpsEl) fpsEl.checked = !!this.settings.showFps;
    const adsSwipeEl = $('set-ads-swipe');
    if (adsSwipeEl) adsSwipeEl.checked = this.settings.adsSwipe !== false;
    txt('set-sens-val', Number(this.settings.sensitivity).toFixed(2));
    txt('set-touch-sens-val', Number(this.settings.touchSensitivity).toFixed(2));
    txt('set-volume-val', `${Math.round(this.settings.volume * 100)}%`);
    this.refreshKeyHints();
    this.renderKeybinds();
    if (!this.layoutEditing) this.applyTouchLayout();
  }

  // ================= 键位调整 =================
  renderKeybinds() {
    const wrap = $('keybind-list');
    if (!wrap) return;
    const kb = this.settings.keybinds || DEFAULT_KEYBINDS;
    wrap.innerHTML = KEY_GROUPS.map((group) => {
      const items = KEY_ACTIONS.filter((a) => a.group === group);
      return `<div class="kb-group"><div class="kb-group-title">${group}</div>${items.map((a) => {
        const cap = this.capturingAction === a.id;
        return `<div class="kb-row"><span>${a.label}</span><button type="button" class="kb-btn${cap ? ' capturing' : ''}" data-action="${a.id}">${cap ? '按下新按键…' : formatKey(kb[a.id])}</button></div>`;
      }).join('')}</div>`;
    }).join('');
  }

  startCapture(action) {
    if (this.capturingAction === action) {
      this.stopCapture();
      return;
    }
    this.capturingAction = action;
    this.renderKeybinds();
    const hint = $('keybind-hint');
    if (hint) hint.textContent = `正在为「${KEY_ACTION_LABEL[action] || action}」设置按键：请按下新按键，Esc 取消`;
    window.addEventListener('keydown', this._onCaptureKey, true);
    window.addEventListener('mousedown', this._onCaptureMouse, true);
  }

  stopCapture() {
    if (!this.capturingAction) return;
    this.capturingAction = null;
    window.removeEventListener('keydown', this._onCaptureKey, true);
    window.removeEventListener('mousedown', this._onCaptureMouse, true);
    this.renderKeybinds();
    const hint = $('keybind-hint');
    if (hint) hint.textContent = '点击右侧按键即可修改；若与其它动作冲突会自动互换。';
  }

  _onCaptureKey(e) {
    if (!this.capturingAction) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const code = e.code;
    if (code === 'Escape') {
      this.stopCapture();
      this.audio?.playUi(false);
      return;
    }
    if (!code || code === 'Unidentified') return;
    this._assignKey(this.capturingAction, code);
  }

  _onCaptureMouse(e) {
    if (!this.capturingAction) return;
    const wrap = $('keybind-list');
    if (wrap && wrap.contains(e.target)) return;
    this.stopCapture();
  }

  _assignKey(action, code) {
    const kb = { ...this.settings.keybinds };
    const prev = kb[action];
    const conflict = Object.keys(kb).find((a) => a !== action && kb[a] === code);
    if (conflict) kb[conflict] = prev;
    kb[action] = code;
    this.settings.keybinds = kb;
    const label = KEY_ACTION_LABEL[action] || action;
    const msg = conflict
      ? `已将「${label}」设为 ${formatKey(code)}，并与「${KEY_ACTION_LABEL[conflict] || conflict}」互换键位`
      : `已将「${label}」设为 ${formatKey(code)}`;
    this.stopCapture();
    const hint = $('keybind-hint');
    if (hint) hint.textContent = msg;
    this.audio?.playUi(true);
    this.callbacks.onSettingsChange?.({ ...this.settings, keybinds: { ...kb } });
    this.refreshKeyHints();
  }

  resetKeybinds() {
    const kb = { ...DEFAULT_KEYBINDS };
    this.settings.keybinds = kb;
    this.stopCapture();
    const hint = $('keybind-hint');
    if (hint) hint.textContent = '已恢复默认键位';
    this.callbacks.onSettingsChange?.({ ...this.settings, keybinds: { ...kb } });
    this.refreshKeyHints();
  }

  // 动态键位提示：HUD / 主菜单 / 暂停 / 操作说明 / 武器槽位
  refreshKeyHints() {
    const kb = this.settings.keybinds || DEFAULT_KEYBINDS;
    const k = (a) => `<kbd>${formatKey(kb[a])}</kbd>`;
    const summary = [
      `<span>${k('forward')}${k('left')}${k('back')}${k('right')}移动</span>`,
      `<span>${k('sprint')}冲刺</span>`,
      `<span>${k('jump')}跳跃/攀爬</span>`,
      `<span>${k('crouch')}蹲伏/滑铲</span>`,
      `<span><kbd>左键</kbd>开火</span>`,
      `<span><kbd>右键</kbd>瞄准</span>`,
      `<span>${k('reload')}换弹</span>`,
      `<span>${k('inspect')}检视</span>`,
      `<span>${k('quickSwap')}快切</span>`,
      `<span>${k('quickKnife')}切刀</span>`,
      `<span>${k('slot1')}${k('slot2')}${k('slot3')}武器</span>`,
      `<span>${k('throwNade')}投掷</span>`,
      `<span>${k('shop')}商店</span>`,
      `<span>${k('scoreboard')}战绩</span>`,
    ].join('');
    const hud = $('key-hints');
    if (hud) hud.innerHTML = `${summary}<span><kbd>Esc</kbd>暂停</span>`;
    const menu = $('menu-key-hints');
    if (menu) menu.innerHTML = `${summary}<span>${k('plantBomb')}安放</span><span><kbd>滚轮</kbd>循环武器</span><span>${k('mute')}静音</span>`;
    const pause = $('pause-key-hints');
    if (pause) pause.innerHTML = `${summary}<span>${k('plantBomb')}安放炸弹</span><span><kbd>滚轮</kbd>循环切换</span><span>${k('mute')}静音</span><span><kbd>Esc</kbd>暂停</span>`;
    const wslots = document.querySelectorAll('#weapon-slots .wslot');
    wslots.forEach((b) => {
      const slot = b.dataset.slot;
      const meta = LOADOUT_SLOTS.find((c) => c.id === slot);
      const keyEl = b.querySelector('b');
      if (keyEl && meta) keyEl.textContent = formatKey(kb[`slot${meta.slot}`]);
    });
    const list = $('controls-key-list');
    if (list) {
      const kk = (a) => `<kbd>${formatKey(kb[a])}</kbd>`;
      const rows = [
        [`${kk('forward')} ${kk('left')} ${kk('back')} ${kk('right')}`, '前后左右移动（方向键同样可用）'],
        [kk('sprint'), '按住冲刺（开火 / 瞄准会退出冲刺）'],
        [kk('jump'), '跳跃；面向箱子 / 矮墙 / 平台等障碍时自动攀爬翻越'],
        [kk('crouch'), '切换蹲伏；冲刺中按下触发滑铲（滑铲中按跳可取消起跳）'],
        ['<kbd>鼠标左键</kbd>', '开火（步枪 / 冲锋枪全自动，手枪 / 狙击枪单发，AWP 需拉栓）'],
        ['<kbd>鼠标右键</kbd>', '按住开镜瞄准；狙击枪进入瞄准镜视野并隐藏枪模，中心仅一个红点'],
        [kk('reload'), '换弹'],
        [kk('inspect'), '检视当前武器，开火或切换可取消'],
        [`${kk('slot1')} ${kk('slot2')} ${kk('slot3')}`, '主武器 / 副武器 / 近战武器（每局仅携带 1 主 + 1 副 + 1 近战）'],
        [kk('quickSwap'), '快速切换到上一把武器'],
        [kk('quickKnife'), '一键切到近战武器 / 再按切回枪械'],
        [kk('nade'), '在已拥有的投掷物之间切换'],
        [kk('throwNade'), '投掷当前投掷物（高爆手雷 / 闪光弹 / 烟雾弹）'],
        [kk('plantBomb'), '攻防模式中站在 A / B 包点内按住以安放炸弹'],
        [kk('shop'), '开局 / 复活后 10 秒内打开商店（攻防模式需金钱，其余免费）'],
        ['<kbd>滚轮</kbd>', '在主武器 → 副武器 → 近战之间循环切换'],
        [kk('scoreboard'), '按住查看实时战绩'],
        ['<kbd>Esc</kbd>', '暂停 / 关闭商店 / 释放鼠标'],
        [kk('mute'), '静音开关'],
      ];
      list.innerHTML = rows.map(([keys, text]) => `<li><span class="kl-keys">${keys}</span><span>${text}</span></li>`).join('');
    }
  }

  // ================= 菜单 =================
  selectMode(id, notify = true) {
    if (!MODES[id]) id = 'ffa';
    this.selectedMode = id;
    const mode = MODES[id];
    document.querySelectorAll('#mode-cards .mode-card').forEach((b) => b.classList.toggle('active', b.dataset.mode === id));
    const desc = $('mode-desc');
    const rules = $('mode-rules');
    if (desc) desc.textContent = mode.desc;
    if (rules) rules.innerHTML = mode.rules.map((r) => `<li>${r}</li>`).join('');
    const main = document.querySelector('#btn-deploy .deploy-main');
    const sub = document.querySelector('#btn-deploy .deploy-sub');
    if (main) main.textContent = id === 'training' ? '进入训练场' : id === 'team' ? '加入对抗' : id === 'attack' ? '进入攻防战' : id === 'duel' ? '开始单挑' : '开始部署';
    if (sub) sub.textContent = id === 'training' ? 'ENTER FIRING RANGE' : id === 'team' ? 'ENTER TEAM DEATHMATCH' : id === 'attack' ? 'ENTER DUST II · ATTACK / DEFEND' : id === 'duel' ? 'ENTER 1V1 DUEL' : 'ENTER THE DROP';
    if (notify) this.callbacks.onModeChange?.(id);
  }

  _refreshLoadoutSlotLabels() {
    const lo = this.settings.loadout || DEFAULT_LOADOUT;
    for (const slot of LOADOUT_SLOT_ORDER) {
      const el = $(`ls-${slot}`);
      const w = WEAPON_BY_ID[lo[slot]];
      if (el && w) el.textContent = w.short;
    }
  }

  selectSlotPreview(slot, notify = true) {
    if (!WEAPONS_BY_SLOT[slot]) slot = 'primary';
    this.selectedSlot = slot;
    document.querySelectorAll('#loadout-slots button').forEach((b) => b.classList.toggle('active', b.dataset.slot === slot));
    const lo = this.settings.loadout || DEFAULT_LOADOUT;
    const target = this.previewBySlot[slot] && WEAPON_BY_ID[this.previewBySlot[slot]]
      ? this.previewBySlot[slot]
      : (lo[slot] || WEAPONS_BY_SLOT[slot][0].id);
    this.selectWeaponPreview(target, notify, { equip: false });
  }

  _renderLoadoutChips() {
    const wrap = $('loadout-tabs');
    if (!wrap) return;
    const list = WEAPONS_BY_SLOT[this.selectedSlot] || [];
    const cols = this.selectedSlot === 'primary' ? 5 : 3;
    wrap.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    wrap.dataset.slot = this.selectedSlot;
    wrap.innerHTML = list.map((w, i) => (
      `<button type="button" data-weapon="${w.id}" class="${w.id === this.selectedWeapon ? 'active' : ''}"><b>${pad2(i + 1)}</b><span>${w.short}</span><small>${w.fireMode === 'melee' ? `${w.weight}kg` : w.caliber}</small></button>`
    )).join('');
  }

  selectWeaponPreview(id, notify = true, opts = {}) {
    const w = WEAPON_BY_ID[id];
    if (!w) return;
    const equip = opts.equip !== false;
    this.selectedWeapon = id;
    this.selectedSlot = w.slot;
    this.previewBySlot[w.slot] = id;
    document.querySelectorAll('#loadout-slots button').forEach((b) => b.classList.toggle('active', b.dataset.slot === w.slot));
    this._renderLoadoutChips();
    if (notify && equip) {
      // 点击武器芯片即把它装备到对应槽位并持久化
      this.settings.loadout = { ...(this.settings.loadout || DEFAULT_LOADOUT), [w.slot]: id };
      this._refreshLoadoutSlotLabels();
      this.callbacks.onLoadoutChange?.({ [w.slot]: id });
    }
    const img = $('loadout-img');
    if (img) {
      img.classList.add('swap');
      img.onload = () => img.classList.remove('swap');
      img.onerror = () => img.classList.remove('swap');
      img.src = `./assets/ui/weapon_${id}.svg`;
      img.alt = w.name;
      setTimeout(() => img.classList.remove('swap'), 260);
    }
    const txt = (eid, v) => { const el = $(eid); if (el) el.textContent = v; };
    txt('loadout-name', w.name);
    txt('loadout-en', w.en);
    txt('loadout-type', w.type.toUpperCase());
    txt('loadout-mode', w.fireLabel);
    txt('loadout-desc', w.desc);
    const stats = $('loadout-stats');
    if (stats) {
      const labels = { damage: '伤害', rate: '射速', accuracy: '精准', mobility: '机动', range: '射程' };
      stats.innerHTML = Object.entries(w.stats).map(([k, v]) => (
        `<div class="stat-row"><span>${labels[k]}</span><div class="sbar"><i style="width:${v}%"></i></div><b>${v}</b></div>`
      )).join('');
    }
    const specs = $('loadout-specs');
    if (specs) {
      if (w.fireMode === 'melee') {
        specs.innerHTML = `<span>重量<b>${w.weight}kg</b></span><span>切换<b>${w.switchTime.toFixed(2)}s</b></span><span>伤害<b>${w.damage}</b></span><span>爆头倍率<b>×${w.headMult.toFixed(1)}</b></span><span>攻击范围<b>${w.range}m</b></span><span>移速<b>${w.moveSpeed}m/s</b></span>`;
      } else {
        const scopeSpec = w.scope ? `<span>瞄准镜<b>${w.zoomLabel}</b></span>` : '';
        specs.innerHTML = `<span>口径<b>${w.caliber}</b></span><span>弹匣<b>${w.mag}</b></span><span>射速<b>${w.rpm} RPM</b></span><span>换弹<b>${w.reloadTime.toFixed(2)}s</b></span><span>爆头<b>×${w.headMult.toFixed(1)}</b></span><span>单发伤害<b>${w.damage}</b></span>${scopeSpec}`;
      }
    }
    if (notify) this.callbacks.onWeaponPreview?.(id);
  }

  // ================= 商店 =================
  showShop(game) {
    this.game = game;
    $('shop-modal')?.classList.remove('hidden');
    this.refreshShop(game);
  }

  hideShop() {
    $('shop-modal')?.classList.add('hidden');
  }

  refreshShop(game, msg) {
    const body = $('shop-body');
    if (!body || !game) return;
    const free = !!game.moneyFree;
    const moneyEl = $('shop-money');
    if (moneyEl) moneyEl.textContent = free ? '免费补给 · FREE' : `$ ${game.money}`;
    const note = $('shop-note');
    if (note) {
      const left = Math.max(0, Math.ceil(game.shopWindowUntil - game.matchElapsed));
      note.textContent = free
        ? '当前模式为免费补给：所有武器、投掷物与盔甲均可免费领取（开局 / 复活后 10 秒内开放）'
        : `攻防模式：购买需要金钱（剩余开放时间约 ${left} 秒，购买期间战斗暂停）`;
    }
    const hint = $('shop-hint');
    if (hint) hint.textContent = msg || (free ? '点击商品即可免费领取，立即生效' : '击杀 +$300 · 安放 +$300 · 回合胜 +$3000 / 负 +$1400');
    const priceOf = (kind, id) => (free ? 0 : game.shopPrice(kind, id));
    const canAfford = (p) => free || game.money >= p;
    const moneyLabel = (p) => (free ? '免费' : `$${p}`);
    const slotTitle = { primary: '主武器（选 1 把携带）', secondary: '副武器（选 1 把手枪）', melee: '近战武器（选 1 把，重量决定切换与伤害）' };
    let html = '';
    for (const slot of LOADOUT_SLOT_ORDER) {
      const list = WEAPONS_BY_SLOT[slot] || [];
      html += `<div class="shop-section"><div class="shop-sec-title">${slotTitle[slot]}</div><div class="shop-grid">`;
      for (const w of list) {
        const equipped = game.loadout[slot] === w.id;
        const price = priceOf('weapon', w.id);
        const afford = canAfford(price);
        const cls = equipped ? 'equipped' : (!afford ? 'cant' : '');
        const sub = equipped ? '已装备' : `${moneyLabel(price)}${w.fireMode === 'melee' ? ` · ${w.weight}kg` : ''}`;
        html += `<button type="button" class="shop-item ${cls}" data-kind="weapon" data-id="${w.id}" ${equipped ? 'disabled' : ''}><span class="si-name">${w.name}</span><span class="si-sub">${sub}</span></button>`;
      }
      html += '</div></div>';
    }
    html += '<div class="shop-section"><div class="shop-sec-title">投掷物</div><div class="shop-grid">';
    for (const tid of THROWABLE_ORDER) {
      const t = THROWABLES[tid];
      const owned = game.throwables[tid] || 0;
      const price = priceOf('throw', tid);
      const afford = canAfford(price);
      const maxed = owned >= t.max;
      const cls = maxed ? 'equipped' : (!afford ? 'cant' : '');
      html += `<button type="button" class="shop-item ${cls}" data-kind="throw" data-id="${tid}" ${maxed ? 'disabled' : ''}><span class="si-name">${t.name} <em>${owned}/${t.max}</em></span><span class="si-sub">${maxed ? '已满' : moneyLabel(price)}</span></button>`;
    }
    html += '</div></div><div class="shop-section"><div class="shop-sec-title">护甲</div><div class="shop-grid">';
    const p = game.player;
    for (const aid of Object.keys(ARMOR_ITEMS)) {
      const ar = ARMOR_ITEMS[aid];
      const price = priceOf('armor', aid);
      const afford = canAfford(price);
      const owned = p.armor >= ar.armor && (p.helmet || !ar.helmet);
      const cls = owned ? 'equipped' : (!afford ? 'cant' : '');
      html += `<button type="button" class="shop-item ${cls}" data-kind="armor" data-id="${aid}" ${owned ? 'disabled' : ''}><span class="si-name">${ar.name}</span><span class="si-sub">${owned ? '已拥有' : moneyLabel(price)}</span></button>`;
    }
    html += '</div></div>';
    body.innerHTML = html;
  }

  // ================= 弹窗 =================
  openModal(name) {
    if (name === 'settings') {
      $('settings-modal')?.classList.remove('hidden');
      this.renderKeybinds();
      const hint = $('keybind-hint');
      if (hint && !this.capturingAction) hint.textContent = '点击右侧按键即可修改；若与其它动作冲突会自动互换。';
    } else if (name === 'controls') $('controls-modal')?.classList.remove('hidden');
  }

  openKeybinds() {
    this.openModal('settings');
    requestAnimationFrame(() => {
      const sec = document.querySelector('#settings-modal .kb-section');
      if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  }

  closeModal(name) {
    if (name === 'settings' || !name) {
      this.stopCapture();
      $('settings-modal')?.classList.add('hidden');
    }
    if (name === 'controls' || !name) $('controls-modal')?.classList.add('hidden');
  }

  anyModalOpen() {
    return !$('settings-modal')?.classList.contains('hidden') || !$('controls-modal')?.classList.contains('hidden');
  }

  closeAllModals() {
    this.closeModal();
  }

  // ================= 屏幕切换 =================
  showLoading() { $('loading')?.classList.remove('hidden'); }
  hideLoading() { $('loading')?.classList.add('hidden'); }
  setLoading(pct, text) {
    const fill = $('loading-bar-fill');
    if (fill) fill.style.width = `${clamp(pct, 0, 100)}%`;
    const st = $('loading-status');
    if (st && text) st.textContent = text;
  }

  showMenu() {
    $('menu')?.classList.remove('hidden');
    $('hud')?.classList.add('hidden');
    $('pause')?.classList.add('hidden');
    $('results')?.classList.add('hidden');
    this.scoreboardOpen = false;
    $('scoreboard')?.classList.add('hidden');
    this.clearTransient();
  }

  showHUD() {
    $('menu')?.classList.add('hidden');
    $('pause')?.classList.add('hidden');
    $('results')?.classList.add('hidden');
    $('hud')?.classList.remove('hidden');
    this.scoreSig = '';
    this.lastHud = {};
    this.applyTouchLayout();
  }

  hideHUD() {
    $('hud')?.classList.add('hidden');
    this.clearTransient();
  }

  showPause(mode) {
    document.body.classList.remove('scoped');
    $('ads-reticle')?.classList.remove('show');
    $('crosshair')?.classList.remove('ads');
    $('pause')?.classList.remove('hidden');
    const line = $('pause-mode-line');
    if (line && mode) line.textContent = `${mode.name} · ${mode.duration ? '5 分钟' : '自由训练'}${mode.id === 'ffa' ? ' · 6 人无限复活' : mode.id === 'team' ? ' · 3V3 团队对抗' : mode.id === 'duel' ? ' · 1V1 单挑 · 先取 8 杀' : ''}`;
    const isTraining = !!mode && mode.id === 'training';
    const endBtn = $('btn-end-training');
    if (endBtn) endBtn.classList.toggle('hidden', !isTraining);
    const resetBtn = $('btn-reset-training');
    if (resetBtn) resetBtn.classList.toggle('hidden', !isTraining);
  }

  hidePause() { $('pause')?.classList.add('hidden'); }

  showResults(res) {
    const panel = $('results-content');
    if (!panel) return;
    panel.className = `results-panel ${res.cls || 'win'}`;
    let tableHtml = '';
    if (res.type === 'ffa') {
      tableHtml = `<div class="rs-table-wrap"><table class="rs-table"><thead><tr><th>#</th><th>佣兵</th><th class="num">击杀</th><th class="num">死亡</th><th class="num">爆头</th><th class="num">K/D</th></tr></thead><tbody>${res.standings.map((p) => (
        `<tr class="${p.isPlayer ? 'me' : ''} ${p.rank === 1 ? 'top1' : ''}">
          <td class="rk">${pad2(p.rank)}</td>
          <td class="pname"><i style="background:${p.color}"></i>${p.name}${p.isPlayer ? '<span class="tag">你</span>' : ''}</td>
          <td class="num">${p.kills}</td><td class="num">${p.deaths}</td><td class="num">${p.headshots}</td><td class="num">${p.kd}</td>
        </tr>`)).join('')}</tbody></table></div>`;
    } else if (res.type === 'team' || res.type === 'attack') {
      const col = (label, score, rows, cls) => `<div class="team-result-col ${cls}">
        <div class="trc-head"><b>${label}</b><span>${score}</span></div>
        ${rows.map((p) => `<div class="trc-row ${p.isPlayer ? 'me' : ''}"><span>${p.name}${p.isPlayer ? ' <em style="font-style:normal;color:#ffb24a">· 你</em>' : ''}</span><span class="num">${p.kills} 杀</span><span class="kd">${p.deaths} 死 · ${p.headshots} 爆头</span></div>`).join('')}
      </div>`;
      tableHtml = `<div class="team-result-grid">${col('ALPHA', res.alphaScore, res.alpha, 'alpha')}${col('BRAVO', res.bravoScore, res.bravo, 'bravo')}</div>`;
    } else {
      tableHtml = `<div class="rs-table-wrap"><div class="rs-note" style="border-left-color:#9be564">${res.trainingNote || ''}</div></div>`;
    }
    panel.innerHTML = `
      <div class="rs-head">
        <div>
          <span class="p-kicker">${res.kicker || 'AFTER ACTION REPORT // 战后报告'}</span>
          <h2 class="rs-title-big">${res.title}</h2>
          <div class="rs-subtitle">${res.subtitle || ''}</div>
        </div>
        <span class="rs-mode-chip">${res.modeChip || ''}</span>
      </div>
      <div class="rs-stats">
        ${res.stats.map((s) => `<div class="rs-stat ${s.accent ? 'accent' : ''}"><b>${s.value}</b><span>${s.label}</span></div>`).join('')}
      </div>
      <div class="rs-body">
        ${tableHtml}
        <div class="rs-side">
          <div class="rs-note">${res.note || ''}</div>
          ${res.grade ? `<div class="rs-note" style="border-left-color:#9be564"><b>训练评级：</b><span style="font-family:var(--font-mono);font-size:22px;color:#9be564">${res.grade}</span><br/>${res.gradeNote || ''}</div>` : ''}
        </div>
      </div>
      <div class="rs-actions">
        <button type="button" class="btn-primary" data-action="again">再来一局 <small>REDEPLOY</small></button>
        <button type="button" class="btn-ghost" data-action="menu">返回大厅 <small>MAIN MENU</small></button>
      </div>`;
    $('results')?.classList.remove('hidden');
    $('hud')?.classList.add('hidden');
  }

  hideResults() { $('results')?.classList.add('hidden'); }

  // ================= 战斗反馈 =================
  clearTransient() {
    const kf = $('killfeed');
    if (kf) kf.innerHTML = '';
    const fl = $('float-layer');
    if (fl) fl.innerHTML = '';
    const dd = $('damage-dirs');
    if (dd) dd.innerHTML = '';
    $('kill-toast')?.classList.remove('show', 'head', 'multi', 'streak');
    $('respawn-overlay')?.classList.add('hidden');
    $('inspect-tag')?.classList.add('hidden');
    $('damage-vignette')?.classList.remove('hit', 'head', 'low');
    document.body.classList.remove('scoped');
    $('ads-reticle')?.classList.remove('show');
    $('action-bar')?.classList.add('hidden');
    const fo = $('flash-overlay');
    if (fo) fo.style.opacity = '0';
    this._scopeSig = '';
    this.respawnAttack = false;
    const sc = $('scoreboard');
    if (sc) sc.classList.add('hidden');
    this.scoreboardOpen = false;
    document.querySelectorAll('.nameplate').forEach((n) => { n.style.display = 'none'; });
  }

  addKillfeed({ killerName, killerColor, victimName, victimColor, weaponName, headshot, playerKiller, playerVictim, allyKiller, allyVictim, enemyKiller, enemyVictim }) {
    const kf = $('killfeed');
    if (!kf) return;
    const row = document.createElement('div');
    row.className = `kf-row${playerKiller ? ' me-killer' : ''}${playerVictim ? ' me-victim' : ''}`;
    const kc = playerKiller ? '#ffb24a' : allyKiller ? '#7fe6ff' : enemyKiller ? '#ff8a80' : (killerColor || '#fff');
    const vc = playerVictim ? '#ff8a80' : allyVictim ? '#7fe6ff' : enemyVictim ? '#ff8a80' : (victimColor || '#fff');
    row.innerHTML = `<span class="kf-name" style="color:${kc}">${killerName}</span><span class="kf-weapon">${weaponName}</span>${headshot ? '<span class="kf-hs">爆头</span>' : ''}<span class="kf-name" style="color:${vc}">${victimName}</span>`;
    kf.appendChild(row);
    while (kf.children.length > 5) kf.removeChild(kf.firstChild);
    setTimeout(() => row.classList.add('leaving'), 4700);
    setTimeout(() => { if (row.parentNode) row.parentNode.removeChild(row); }, 5200);
  }

  showKillToast(title, sub, type = '') {
    const el = $('kill-toast');
    if (!el) return;
    $('kt-title').textContent = title;
    $('kt-sub').textContent = sub || '';
    el.className = `kill-toast show ${type}`;
    this.ktUntil = performance.now() + 1700;
  }

  showHitmarker(headshot, kill) {
    const el = $('hitmarker');
    if (!el) return;
    el.className = '';
    void el.offsetWidth;
    el.className = `show${headshot ? ' head' : ''}${kill ? ' kill' : ''}`;
  }

  spawnFloatingText(px, py, text, cls = '') {
    const layer = $('float-layer');
    if (!layer) return;
    const d = document.createElement('div');
    d.className = `float-text ${cls}`;
    d.textContent = text;
    d.style.left = `${px}px`;
    d.style.top = `${py}px`;
    layer.appendChild(d);
    setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 1000);
  }

  showDamageDirection(angleRad, headshot = false) {
    const layer = $('damage-dirs');
    if (!layer) return;
    const d = document.createElement('div');
    d.className = `dmg-dir${headshot ? ' head' : ''}`;
    d.style.setProperty('--ang', `${(angleRad * 180) / Math.PI}deg`);
    layer.appendChild(d);
    setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 1200);
  }

  flashDamage(headshot = false) {
    const el = $('damage-vignette');
    if (!el) return;
    el.classList.remove('hit', 'head');
    void el.offsetWidth;
    el.classList.add(headshot ? 'head' : 'hit');
  }

  setInspectTag(visible, weapon) {
    const el = $('inspect-tag');
    if (!el) return;
    el.classList.toggle('hidden', !visible);
    if (visible && weapon) {
      const n = $('inspect-name');
      if (n) n.textContent = `${weapon.name} · ${weapon.type}`;
    }
  }

  showRespawn(killerName, weaponName, opts = {}) {
    const el = $('respawn-overlay');
    if (!el) return;
    this.respawnAttack = !!(opts && opts.attack);
    $('rs-killer').textContent = killerName || '敌人';
    $('rs-weapon').textContent = weaponName ? `被 ${weaponName} 击倒` : '';
    const unit = $('rs-unit');
    if (this.respawnAttack) {
      $('rs-count').textContent = '—';
      if (unit) unit.textContent = '本回合已阵亡 · 等待回合结束';
    } else {
      $('rs-count').textContent = '2.6';
      if (unit) unit.textContent = '秒后重返战场';
    }
    el.classList.remove('hidden');
  }

  flashBlind(strength = 1) {
    const fo = $('flash-overlay');
    if (fo) fo.style.opacity = String(clamp(0.55 + strength * 0.45, 0, 1));
  }

  hideRespawn() { $('respawn-overlay')?.classList.add('hidden'); }

  setScoreboardOpen(open, game) {
    this.scoreboardOpen = open;
    const el = $('scoreboard');
    if (!el) return;
    el.classList.toggle('hidden', !open);
    if (open && game) this._renderScoreboard(el, game);
  }

  _renderScoreboard(el, game) {
    if (game.modeId === 'training') {
      const tr = game.training;
      const acc = tr.shots ? Math.round((tr.hits / tr.shots) * 100) : 0;
      el.innerHTML = `<div class="sb-head"><h3>训练数据</h3><span>FIRING RANGE</span></div>
        <table class="sb-table"><tbody>
          <tr><td>总得分</td><td class="num" style="color:#9be564;font-size:20px">${formatNum(tr.score)}</td></tr>
          <tr><td>命中率</td><td class="num">${acc}%</td></tr>
          <tr><td>命中 / 射击</td><td class="num">${tr.hits} / ${tr.shots}</td></tr>
          <tr><td>爆头次数</td><td class="num">${tr.headshots}</td></tr>
          <tr><td>最高连击</td><td class="num">×${tr.maxCombo}</td></tr>
          <tr><td>训练时长</td><td class="num">${formatTime(tr.elapsed)}</td></tr>
        </tbody></table><div class="sb-hint">松开 Tab / 点击战绩按钮关闭</div>`;
      return;
    }
    if (game.modeId === 'team' || game.modeId === 'attack') {
      const isAttack = game.modeId === 'attack';
      const all = [...game.bots, game.playerEntity];
      const row = (p, team) => `<tr class="${p.isPlayer ? 'me' : ''}"><td class="nm"><i style="background:${team === 'alpha' ? '#45d6ff' : '#ff5a4d'}"></i>${p.isPlayer ? '你 · GHOST-01' : p.name}</td><td class="num">${p.kills}</td><td class="num">${p.deaths}</td><td class="num">${p.headshots}</td></tr>`;
      const alpha = all.filter((p) => p.team === 'alpha').sort((a, b) => b.kills - a.kills);
      const bravo = all.filter((p) => p.team === 'bravo').sort((a, b) => b.kills - a.kills);
      const sa = isAttack ? (game.attack?.wins.alpha || 0) : game.teamScores.alpha;
      const sb = isAttack ? (game.attack?.wins.bravo || 0) : game.teamScores.bravo;
      el.innerHTML = `<div class="sb-head"><h3>${isAttack ? '攻防模式 · 实时战绩' : '团队对抗 · 实时战绩'}</h3><span>${isAttack ? 'ATTACK / DEFEND' : 'TEAM DEATHMATCH'}</span></div>
        <div class="sb-team-head"><div class="sbt alpha">${isAttack ? '进攻方' : 'ALPHA'}<b>${sa}</b></div><div class="sbt bravo">${isAttack ? '防守方' : 'BRAVO'}<b>${sb}</b></div></div>
        <table class="sb-table"><thead><tr><th>${isAttack ? '进攻方（你）' : 'ALPHA 小队'}</th><th class="num">击杀</th><th class="num">死亡</th><th class="num">爆头</th></tr></thead><tbody>${alpha.map((p) => row(p, 'alpha')).join('')}</tbody></table>
        <table class="sb-table" style="margin-top:10px"><thead><tr><th>${isAttack ? '防守方' : 'BRAVO 小队'}</th><th class="num">击杀</th><th class="num">死亡</th><th class="num">爆头</th></tr></thead><tbody>${bravo.map((p) => row(p, 'bravo')).join('')}</tbody></table>
        <div class="sb-hint">${isAttack ? `先赢 ${ATTACK_CONFIG.winsNeeded} 回合获胜 · 当前第 ${game.attack?.round || 1} 回合` : '5 分钟内团队击杀数领先者获胜'}</div>`;
      return;
    }
    if (game.modeId === 'duel') {
      const target = game.duelTarget || MODES.duel?.killTarget || 8;
      const all = [game.playerEntity, ...game.bots].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.headshots - a.headshots);
      el.innerHTML = `<div class="sb-head"><h3>一打一 · 实时战绩</h3><span>1V1 DUEL</span></div>
        <table class="sb-table"><thead><tr><th>#</th><th>佣兵</th><th class="num">击杀</th><th class="num">死亡</th><th class="num">爆头</th></tr></thead><tbody>
        ${all.map((p, i) => `<tr class="${p.isPlayer ? 'me' : ''}"><td class="num">${pad2(i + 1)}</td><td class="nm"><i style="background:${p.isPlayer ? '#ff9d3c' : p.color}"></i>${p.isPlayer ? '你 · GHOST-01' : p.name}</td><td class="num">${p.kills}</td><td class="num">${p.deaths}</td><td class="num">${p.headshots}</td></tr>`).join('')}
        </tbody></table><div class="sb-hint">先取 ${target} 杀立即获胜 · 5 分钟到点击杀领先者胜 · 无限复活</div>`;
      return;
    }
    const all = [game.playerEntity, ...game.bots].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.headshots - a.headshots);
    el.innerHTML = `<div class="sb-head"><h3>大乱斗 · 实时战绩</h3><span>FREE-FOR-ALL</span></div>
      <table class="sb-table"><thead><tr><th>#</th><th>佣兵</th><th class="num">击杀</th><th class="num">死亡</th><th class="num">爆头</th></tr></thead><tbody>
      ${all.map((p, i) => `<tr class="${p.isPlayer ? 'me' : ''}"><td class="num">${pad2(i + 1)}</td><td class="nm"><i style="background:${p.isPlayer ? '#ff9d3c' : p.color}"></i>${p.isPlayer ? '你 · GHOST-01' : p.name}</td><td class="num">${p.kills}</td><td class="num">${p.deaths}</td><td class="num">${p.headshots}</td></tr>`).join('')}
      </tbody></table><div class="sb-hint">5 分钟结束时击杀最多者获胜 · 无限复活</div>`;
  }

  // ================= 小地图与罗盘 =================
  initMinimap(world) {
    this.worldRef = world;
    const half = world.half || ARENA_HALF;
    this.minimapHalf = half;
    const size = 360;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const toX = (x) => ((x + half) / (half * 2)) * size;
    const toY = (z) => ((z + half) / (half * 2)) * size;
    const scale = size / (half * 2);
    const isDust = world.mapId === 'dust2';
    const isDuel = world.mapId === 'duel';
    const isSand = isDust || isDuel;
    ctx.fillStyle = isSand ? '#2a2216' : '#131a21';
    ctx.fillRect(0, 0, size, size);
    // 网格
    ctx.strokeStyle = isSand ? 'rgba(255,235,200,0.06)' : 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    for (let m = -Math.floor(half / 10) * 10; m <= half; m += 10) {
      ctx.beginPath(); ctx.moveTo(toX(m), 0); ctx.lineTo(toX(m), size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, toY(m)); ctx.lineTo(size, toY(m)); ctx.stroke();
    }
    if (isDust) {
      // 沙二：可通行区域底色
      ctx.fillStyle = 'rgba(232, 200, 140, 0.2)';
      const floors = [
        [-14, 14, 44, 58], [-44, -14, 44, 54], [14, 46, 44, 54], [-7, 7, -44, 44], [38, 50, 34, 44],
        [40.4, 45.6, 24, 32], [38, 50, -12, 24], [7, 24, 0, 8], [16, 24, -24, 0], [24, 52, -44, -12],
        [-52, -24, -44, -12], [-44, -32, -14, 44], [-12, 12, -58, -44], [12, 24, -50, -42], [-24, -12, -50, -42],
      ];
      for (const [x0, x1, z0, z1] of floors) ctx.fillRect(toX(x0), toY(z0), (x1 - x0) * scale, (z1 - z0) * scale);
    } else if (isDuel) {
      // 一打一竞技场：整块可行走区域底色
      ctx.fillStyle = 'rgba(232, 200, 140, 0.2)';
      const inner = half - 2;
      ctx.fillRect(toX(-inner), toY(-inner), inner * 2 * scale, inner * 2 * scale);
    } else {
      // 训练通道底色 + 区域文字
      ctx.fillStyle = 'rgba(155, 229, 100, 0.07)';
      ctx.fillRect(toX(-15), toY(30), 30 * scale, 45 * scale);
      ctx.font = 'bold 22px "Microsoft YaHei", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillText('A 仓', toX(-44), toY(-42) + 8);
      ctx.fillText('C 堆场', toX(46), toY(-43) + 8);
      ctx.fillText('D 罐区', toX(-48), toY(32) + 8);
      ctx.fillText('B 维修站', toX(48), toY(54) + 8);
      ctx.fillStyle = 'rgba(155,229,100,0.42)';
      ctx.font = 'bold 17px "Microsoft YaHei", Arial, sans-serif';
      ctx.fillText('训练场', toX(0), toY(42));
    }
    // 掩体 / 建筑
    const tagColors = world.tagColors || {
      container: '#42606b', wall: '#6a6e76', boundary: '#3a424c', platform: '#8a7350', tank: '#5d7168',
      barrier: '#89929d', sandbag: '#8d7d5f', crate: '#8b6c43', roof: '#3a3f46', lowwall: '#6d747d', backstop: '#555c65',
      generator: '#7c5a3c', shelf: '#5f656d', table: '#5f656d', bench: '#5f656d', mast: '#a36a30',
      truck: '#6f7f8c', building: '#8a8f96',
    };
    for (const col of world.colliders) {
      if (col.tag === 'roof' || col.minY > 1.8) continue;
      ctx.fillStyle = tagColors[col.tag] || '#4f5964';
      const x = toX(col.minX), y = toY(col.minZ), w = Math.max(1.5, (col.maxX - col.minX) * scale), h = Math.max(1.5, (col.maxZ - col.minZ) * scale);
      ctx.fillRect(x, y, w, h);
      if (col.tag === 'container' || (isSand && (col.tag === 'd2building' || col.tag === 'd2wall'))) {
        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
    }
    // 坡道 / 台阶
    for (const r of world.ramps) {
      ctx.fillStyle = 'rgba(255, 180, 90, 0.35)';
      ctx.fillRect(toX(r.x0), toY(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
    }
    // 区域标签（沙二 / 一打一竞技场）
    if (isSand) {
      ctx.textAlign = 'center';
      for (const rg of world.regions || []) {
        ctx.fillStyle = rg.color || 'rgba(255,255,255,0.4)';
        ctx.font = `bold ${rg.size || 15}px "Microsoft YaHei", Arial, sans-serif`;
        ctx.fillText(rg.text, toX(rg.x), toY(rg.z) + 5);
      }
    }
    // 边界
    ctx.strokeStyle = isSand ? 'rgba(255, 190, 110, 0.6)' : 'rgba(255, 170, 90, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(toX(-half) + 2, toY(-half) + 2, half * 2 * scale - 4, half * 2 * scale - 4);
    // 北向标记
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', size / 2, 24);
    this.minimapBg = c;
  }

  _drawMinimap(game) {
    const canvas = $('minimap');
    if (!canvas || !this.minimapBg) return;
    const ctx = canvas.getContext('2d');
    const S = canvas.width;
    ctx.clearRect(0, 0, S, S);
    ctx.drawImage(this.minimapBg, 0, 0, S, S);
    const half = this.minimapHalf || ARENA_HALF;
    const toX = (x) => ((x + half) / (half * 2)) * S;
    const toY = (z) => ((z + half) / (half * 2)) * S;
    const p = game.player;
    const px = toX(p.pos.x);
    const py = toY(p.pos.z);
    // 视野扇形：地图坐标中前方 = (-sin yaw, -cos yaw)（x 向右，y 向下），
    // 朝向角 = atan2(fz, fx)，旋转到该角度后扇形以本地 +X 轴为中心
    const yaw = p.yaw;
    const cone = 0.6;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const fwdAng = Math.atan2(fwdZ, fwdX);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(fwdAng);
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 70);
    grad.addColorStop(0, 'rgba(255, 200, 130, 0.32)');
    grad.addColorStop(1, 'rgba(255, 200, 130, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 70, -cone, cone);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 目标 / 机器人
    if (game.modeId === 'training') {
      for (const t of game.targets) {
        ctx.fillStyle = t.hittable ? '#ffb24a' : 'rgba(255,178,74,0.3)';
        ctx.beginPath();
        ctx.arc(toX(t.x), toY(t.z), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    } else {
      const now = game.matchElapsed;
      const teamMode = game.modeId === 'team' || game.modeId === 'attack';
      for (const b of game.bots) {
        if (!b.alive) continue;
        const isAlly = teamMode && b.team === 'alpha';
        const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
        const revealed = isAlly || d < 26 || (now - (b.lastFireTime ?? -99) < 2.2) || b.visibleToPlayer;
        if (!revealed) continue;
        const bx = toX(b.pos.x), by = toY(b.pos.z);
        ctx.fillStyle = isAlly ? '#45d6ff' : '#ff5a4d';
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (b.lastFireTime && now - b.lastFireTime < 0.6) {
          ctx.strokeStyle = isAlly ? 'rgba(69,214,255,0.6)' : 'rgba(255,90,77,0.6)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(bx, by, 9, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // 攻防模式：已安放炸弹位置
      if (game.modeId === 'attack' && game.attack && game.attack.bomb && game.attack.bomb.state === 'planted') {
        const bx = toX(game.attack.bomb.x);
        const by = toY(game.attack.bomb.z);
        const pulse = 0.6 + 0.4 * Math.sin(now * 9);
        ctx.fillStyle = `rgba(255, 70, 50, ${0.55 + pulse * 0.45})`;
        ctx.beginPath();
        ctx.arc(bx, by, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,220,150,0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, 10 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // 玩家箭头
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffb24a';
    ctx.strokeStyle = '#1a1208';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawCompass(game) {
    const canvas = $('compass');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const heading = (((-game.player.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const pxPerDeg = 7.4;
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -80; d <= 80; d += 5) {
      const deg = Math.round(heading / 5) * 5 + d;
      const norm = ((deg % 360) + 360) % 360;
      const x = W / 2 + (deg - heading) * pxPerDeg;
      if (x < -20 || x > W + 20) continue;
      const isMajor = norm % 15 === 0;
      const isCard = norm % 45 === 0;
      const edgeFade = 1 - Math.min(1, Math.abs(x - W / 2) / (W / 2));
      ctx.globalAlpha = clamp(edgeFade * 1.25, 0, 1);
      ctx.strokeStyle = isCard ? 'rgba(255,190,110,0.95)' : isMajor ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = isCard ? 3 : isMajor ? 2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x, H - (isCard ? 16 : isMajor ? 10 : 5));
      ctx.stroke();
      if (isCard) {
        const label = names[norm];
        ctx.fillStyle = label === 'N' ? '#ffb24a' : '#eef2f6';
        ctx.font = 'bold 24px "Bahnschrift", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, 22);
      } else if (isMajor) {
        ctx.fillStyle = 'rgba(210,220,232,0.65)';
        ctx.font = '600 16px "Consolas", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(norm), x, 24);
      }
    }
    ctx.globalAlpha = 1;
    // 中央当前方向读数
    ctx.fillStyle = 'rgba(8,11,16,0.78)';
    ctx.fillRect(W / 2 - 34, 0, 68, 24);
    ctx.fillStyle = '#ffb24a';
    ctx.font = 'bold 18px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, 13);
  }

  // ================= 每帧 HUD =================
  updateHUD(game) {
    const hud = $('hud');
    if (!hud || hud.classList.contains('hidden')) return;
    const mode = game.mode;
    const p = game.player;
    const now = game.matchElapsed;
    const txt = (id, val) => {
      const el = $(id);
      if (el && this.lastHud[id] !== val) {
        el.textContent = val;
        this.lastHud[id] = val;
      }
    };

    const atk = game.attack;
    const isAttack = mode.id === 'attack';

    // 顶栏信息
    txt('hud-mode-name', mode.name);
    if (mode.id === 'training') {
      txt('hud-timer', formatTime(game.training.elapsed));
      txt('hud-objective', '头部100 / 躯干50 / 腹部30 / 四肢15');
      const up = game.targets.filter((t) => t.hittable).length;
      txt('hud-alive', `${up}/${game.targets.length} 靶位`);
    } else if (isAttack && atk) {
      txt('hud-timer', formatTime(game.timeLeft));
      let obj = '前往包点安放炸弹';
      if (atk.roundState === 'buy') obj = `购买阶段 · 第 ${atk.round} 回合`;
      else if (atk.roundState === 'live') obj = `前往 ${atk.site} 包点安放炸弹`;
      else if (atk.roundState === 'planted') obj = `炸弹已安放 · 守住 ${atk.bomb.timer.toFixed(0)}s`;
      else if (atk.roundState === 'ended') obj = '回合结束';
      txt('hud-objective', obj);
      const aAlive = game.bots.filter((b) => b.alive && b.team === 'alpha').length + (p.alive ? 1 : 0);
      const bAlive = game.bots.filter((b) => b.alive && b.team === 'bravo').length;
      txt('hud-alive', `进攻 ${aAlive} · 防守 ${bAlive}`);
    } else if (mode.id === 'duel') {
      txt('hud-timer', formatTime(game.timeLeft));
      const target = game.duelTarget || MODES.duel?.killTarget || 8;
      txt('hud-objective', `先取 ${target} 杀获胜`);
      const rival = game.bots[0];
      txt('hud-alive', rival ? `${rival.kills} 杀对手` : '1V1');
    } else {
      txt('hud-timer', formatTime(game.timeLeft));
      txt('hud-objective', mode.id === 'team' ? '团队击杀领先者获胜' : '击杀最多者获胜');
      const alive = game.bots.filter((b) => b.alive).length + (p.alive ? 1 : 0);
      txt('hud-alive', `${alive} 存活`);
    }
    const timerEl = $('hud-timer');
    if (timerEl) timerEl.classList.toggle('urgent', mode.id !== 'training' && game.timeLeft <= 30 && game.timeLeft > 0);

    // 计分板
    this._updateScorePanel(game);

    // 生命 / 护甲
    const hp = Math.max(0, Math.ceil(p.hp));
    txt('hud-hp', String(hp));
    const fill = $('hud-hp-fill');
    if (fill) {
      fill.style.width = `${clamp(p.hp, 0, 100)}%`;
      fill.className = p.hp <= 30 ? 'low' : p.hp <= 60 ? 'mid' : '';
    }
    txt('hud-armor', String(Math.ceil(p.armor || 0)));
    const hw = document.querySelector('.health-wrap');
    if (hw) hw.classList.toggle('low', p.hp <= 30 && p.alive);
    const prot = $('hud-protect');
    if (prot) prot.classList.toggle('hidden', !(p.alive && now < p.spawnProtectUntil));
    const vig = $('damage-vignette');
    if (vig) vig.classList.toggle('low', p.alive && p.hp <= 30 && now - p.lastDamageTime < 4.5);

    // 武器
    const w = WEAPON_BY_ID[game.weaponId];
    const am = game.ammo[game.weaponId];
    if (w && am) {
      txt('hud-weapon-name', w.name);
      txt('hud-fire-mode', w.fireLabel);
      txt('hud-weapon-type', `${w.type} · ${w.caliber}`);
      if (w.fireMode === 'melee') {
        txt('hud-ammo', '—');
        txt('hud-reserve', '—');
      } else {
        txt('hud-ammo', String(am.mag));
        txt('hud-reserve', mode.id === 'training' ? '∞' : String(am.reserve));
      }
      const ammoEl = $('hud-ammo');
      if (ammoEl) ammoEl.className = w.fireMode === 'melee' ? '' : am.mag === 0 ? 'empty' : am.mag <= Math.max(2, Math.ceil(w.mag * 0.25)) ? 'low' : '';
      let hint = '';
      const reloading = game.vm.isReloading;
      const reloadKey = formatKey(this.settings.keybinds?.reload || 'KeyR');
      if (reloading) hint = '换弹中…';
      else if (w.fireMode !== 'melee') {
        if (am.mag === 0 && (am.reserve > 0 || mode.id === 'training')) hint = `按 ${reloadKey} 换弹`;
        else if (am.mag === 0) hint = '弹药耗尽 · 切换武器';
        else if (am.mag <= Math.ceil(w.mag * 0.25) && (am.reserve > 0 || mode.id === 'training')) hint = '弹药不足';
      }
      txt('hud-reload-hint', hint);
      const rb = document.querySelector('.reload-bar');
      const rf = $('hud-reload-fill');
      if (rb && rf) {
        rb.classList.toggle('active', reloading);
        rf.style.width = reloading ? `${clamp(game.vm.reloadProgress * 100, 0, 100)}%` : '0%';
      }
      // 武器槽高亮（按携带槽位）+ 显示各槽位当前武器
      document.querySelectorAll('#weapon-slots .wslot').forEach((b) => {
        const slot = b.dataset.slot;
        b.classList.toggle('active', slot === w.slot);
        const em = b.querySelector('em');
        if (em) {
          const cw = WEAPON_BY_ID[game.loadout?.[slot]];
          em.textContent = cw ? cw.short : '';
        }
      });
      document.querySelectorAll('#mobile-weapon-bar button').forEach((b) => {
        const slot = b.dataset.slot;
        b.classList.toggle('active', slot === w.slot);
        const sm = b.querySelector('small');
        if (sm) {
          const cw = WEAPON_BY_ID[game.loadout?.[slot]];
          if (cw && sm.textContent !== cw.short) sm.textContent = cw.short;
        }
      });
    }

    // 投掷物 / 金钱
    const curNade = game.currentNade ? game.currentNade() : null;
    if (curNade) {
      const t = THROWABLES[curNade];
      txt('hud-nade', `${t.short} ×${game.throwables[curNade] || 0}`);
    } else {
      txt('hud-nade', '无投掷物');
    }
    const moneyEl = $('hud-money');
    if (moneyEl) {
      const showMoney = isAttack && !game.moneyFree;
      moneyEl.classList.toggle('hidden', !showMoney);
      if (showMoney) txt('hud-money', `$ ${game.money}`);
    }
    // 安放 / 拆弹进度条
    const ab = $('action-bar');
    if (ab) {
      const act = game.planting || game.defusing;
      ab.classList.toggle('hidden', !act);
      if (act) {
        txt('action-label', act.label || '进行中');
        const af = $('action-fill');
        if (af) af.style.width = `${clamp((act.progress || 0) * 100, 0, 100)}%`;
      }
    }
    // 闪光弹致盲遮罩
    const fo = $('flash-overlay');
    if (fo) {
      const left = Math.max(0, (game.flashUntil || 0) - now);
      let op = 0;
      if (left > 0) {
        const total = 1.2 + (game.flashStrength || 0.6) * 1.8;
        op = clamp(left / total, 0, 1) * (0.55 + 0.45 * (game.flashStrength || 0.6));
      }
      fo.style.opacity = op > 0.01 ? op.toFixed(2) : '0';
    }

    // 准星 / 开镜准星 / 狙击镜
    const ch = $('crosshair');
    const adsK = game.vm.adsT;
    const scoped = !!game.scoped;
    if (ch) {
      const gap = game.getCrosshairGap();
      if (this.lastHud.gap !== gap) {
        ch.style.setProperty('--gap', `${gap.toFixed(1)}px`);
        this.lastHud.gap = gap;
      }
      const hidden = !p.alive || game.vm.isSwitching;
      const isGun = !!w && w.fireMode !== 'melee';
      ch.classList.toggle('ads', adsK > 0.55 && isGun && !scoped);
      ch.classList.toggle('knife', !!w && w.fireMode === 'melee');
      ch.classList.toggle('hidden-ch', hidden || scoped);
    }
    const adsReticle = $('ads-reticle');
    if (adsReticle) {
      const showReticle = !!(p.alive && w && w.fireMode !== 'melee' && !w.scope && adsK > 0.55 && !game.vm.isSwitching && !game.vm.isReloading);
      adsReticle.classList.toggle('show', showReticle);
    }
    const scopeOn = scoped && p.alive;
    if (document.body.classList.contains('scoped') !== scopeOn) document.body.classList.toggle('scoped', scopeOn);
    if (scopeOn && w) {
      const sig = `${w.id}|${w.zoomLabel || ''}`;
      if (sig !== this._scopeSig) {
        this._scopeSig = sig;
        txt('scope-zoom', w.zoomLabel || '');
        txt('scope-name', w.name);
      }
    }
    const adsBtn = $('btn-ads');
    if (adsBtn) adsBtn.classList.toggle('pressed', game.vm.adsT > 0.5);

    // 帧率
    const nowTs = performance.now();
    const fpsEl = $('fps-counter');
    if (fpsEl) {
      const show = this.settings.showFps && game.fps > 0;
      fpsEl.style.display = show ? 'block' : 'none';
      // 帧率文字每 0.45s 刷新一次，避免每帧写 DOM
      if (show && nowTs - (this._fpsAt || 0) >= 450) {
        this._fpsAt = nowTs;
        txt('fps-counter', `${Math.round(game.fps)} FPS · ${game.currentQualityLabel || ''}`);
      }
    }

    // 罗盘 / 小地图（触屏端降低重绘频率，减少 2D 画布与合成开销）
    const compassGap = this.touchMode ? 34 : 0;
    const mapGap = this.touchMode ? 55 : 0;
    if (!compassGap || nowTs - (this._compassAt || 0) >= compassGap) {
      this._compassAt = nowTs;
      this._drawCompass(game);
    }
    if (!mapGap || nowTs - (this._mapAt || 0) >= mapGap) {
      this._mapAt = nowTs;
      this._drawMinimap(game);
    }

    // 击杀播报定时隐藏
    if (this.ktUntil && performance.now() > this.ktUntil) {
      $('kill-toast')?.classList.remove('show');
      this.ktUntil = 0;
    }
    // 重生倒计时
    if (!p.alive) {
      const c = $('rs-count');
      if (c) {
        if (isAttack && atk) {
          c.textContent = '—';
          const unit = $('rs-unit');
          if (unit) unit.textContent = atk.roundState === 'ended' ? '回合结束 · 即将进入下一回合' : '本回合已阵亡 · 等待回合结束';
        } else {
          c.textContent = Math.max(0, p.respawnAt - now).toFixed(1);
        }
      }
    }
    // 战绩面板刷新
    if (this.scoreboardOpen) {
      const el = $('scoreboard');
      const sig = `${mode.id}|${Math.floor(now * 2)}|${p.kills}|${p.deaths}|${game.teamScores.alpha}|${game.teamScores.bravo}|${game.training.score}|${atk ? `${atk.wins.alpha}.${atk.wins.bravo}.${atk.round}` : ''}`;
      if (el && this._sbSig !== sig) {
        this._sbSig = sig;
        this._renderScoreboard(el, game);
      }
    }
  }

  _updateScorePanel(game) {
    const panel = $('score-panel');
    if (!panel) return;
    const mode = game.modeId;
    if (mode === 'attack' && game.attack) {
      const a = game.attack;
      const p = game.player;
      const aliveA = game.bots.filter((b) => b.alive && b.team === 'alpha').length + (p.alive ? 1 : 0);
      const aliveB = game.bots.filter((b) => b.alive && b.team === 'bravo').length;
      const bombTxt = a.bomb.state === 'planted' ? `炸弹倒计时 ${a.bomb.timer.toFixed(1)}s` : (p.alive ? '炸弹：携带中' : '炸弹：未安放');
      const stateTxt = a.roundState === 'buy' ? '购买阶段' : a.roundState === 'live' ? '进行中' : a.roundState === 'planted' ? '炸弹已安放' : '回合结束';
      const sig = `atk|${a.round}|${a.roundState}|${a.wins.alpha}|${a.wins.bravo}|${game.money}|${Math.ceil(a.roundTime)}|${a.bomb.state}|${Math.ceil(a.bomb.timer)}|${aliveA}|${aliveB}|${Math.ceil(p.armor || 0)}|${p.helmet ? 1 : 0}`;
      if (sig === this.scoreSig) return;
      this.scoreSig = sig;
      const tip = a.roundState === 'buy' ? '购买阶段：按 B 打开商店购买武器 / 投掷物 / 盔甲'
        : a.roundState === 'planted' ? '守住炸弹直到引爆，或消灭拆弹的防守方'
        : '前往 A / B 包点，站在包点内按住安放键安放炸弹';
      panel.innerHTML = `<div class="sp-head"><b>攻防模式 // 沙二小镇</b><span>第 ${a.round} 回合 · ${stateTxt}</span></div>
        <div class="team-score">
          <div class="ts-side alpha"><span class="ts-tag">进攻方（你）</span><span class="ts-num">${a.wins.alpha}</span></div>
          <span class="ts-vs">:</span>
          <div class="ts-side bravo"><span class="ts-tag">防守方</span><span class="ts-num">${a.wins.bravo}</span></div>
        </div>
        <div class="atk-info">
          <div class="atk-row"><span>回合倒计时</span><b>${formatTime(a.roundTime)}</b></div>
          <div class="atk-row"><span>${bombTxt}</span><b>先赢 ${a.winsNeeded} 回合</b></div>
          <div class="atk-row"><span>金钱</span><b style="color:#ffd15c">$ ${game.money}</b></div>
          <div class="atk-row"><span>存活：进攻 ${aliveA} / 防守 ${aliveB}</span><b>主攻 ${a.site}</b></div>
        </div>
        <div class="tr-zones">${tip}</div>`;
      return;
    }
    if (mode === 'duel') {
      const rival = game.bots[0];
      const target = game.duelTarget || MODES.duel?.killTarget || 8;
      const myK = game.playerEntity.kills;
      const opK = rival ? rival.kills : 0;
      const sig = `duel|${myK}|${opK}|${Math.ceil(game.timeLeft)}`;
      if (sig === this.scoreSig) return;
      this.scoreSig = sig;
      panel.innerHTML = `<div class="sp-head"><b>一打一 // 1V1 单挑</b><span>先取 ${target} 杀</span></div>
        <div class="team-score">
          <div class="ts-side alpha"><span class="ts-tag">GHOST-01（你）</span><span class="ts-num">${myK}</span></div>
          <span class="ts-vs">VS</span>
          <div class="ts-side bravo"><span class="ts-tag">${rival ? rival.name : '对手'}</span><span class="ts-num">${opK}</span></div>
        </div>
        <div class="atk-info">
          <div class="atk-row"><span>胜利条件</span><b>${target} 杀 / 5 分钟领先</b></div>
          <div class="atk-row"><span>剩余时间</span><b>${formatTime(game.timeLeft)}</b></div>
        </div>
        <div class="tr-zones">无限复活 · 击杀对手 ${target} 次立即获胜</div>`;
      return;
    }
    if (mode === 'training') {
      const tr = game.training;
      const acc = tr.shots ? Math.round((tr.hits / tr.shots) * 100) : 0;
      const mult = tr.combo >= 5 ? 2.0 : tr.combo === 4 ? 1.8 : tr.combo === 3 ? 1.5 : tr.combo === 2 ? 1.2 : 1.0;
      const sig = `tr|${tr.score}|${acc}|${tr.headshots}|${tr.combo}|${mult.toFixed(1)}`;
      if (sig === this.scoreSig) return;
      this.scoreSig = sig;
      panel.innerHTML = `<div class="training-card">
        <div class="sp-head"><b>训练场 // 实时数据</b><span>RANGE</span></div>
        <div class="tr-score"><span>总得分 SCORE</span><b>${formatNum(tr.score)}</b></div>
        <div class="tr-grid">
          <div class="tr-cell"><b>${acc}%</b><span>命中率</span></div>
          <div class="tr-cell"><b>${tr.headshots}</b><span>爆头</span></div>
          <div class="tr-cell"><b>${tr.hits}</b><span>命中</span></div>
        </div>
        <div class="tr-combo"><span>连击倍率 <b>×${mult.toFixed(1)}</b></span><span>最高连击 ${tr.maxCombo}</span></div>
        <div class="tr-zones">爆头 100 · 躯干 50 · 腹部 30 · 四肢 15<br/>连续命中 2.4 秒内提升倍率，最多 ×2.0</div>
      </div>`;
      return;
    }
    if (mode === 'team') {
      const all = [...game.bots, game.playerEntity];
      const alpha = all.filter((p) => p.team === 'alpha').sort((a, b) => b.kills - a.kills);
      const bravo = all.filter((p) => p.team === 'bravo').sort((a, b) => b.kills - a.kills);
      const sa = game.teamScores.alpha, sb = game.teamScores.bravo;
      const sig = `tm|${sa}|${sb}|${alpha.map((p) => p.kills).join(',')}|${bravo.map((p) => p.kills).join(',')}`;
      if (sig === this.scoreSig) return;
      this.scoreSig = sig;
      const total = Math.max(1, sa + sb);
      const row = (p, cls) => `<div class="tc-row ${p.isPlayer ? 'me' : ''}"><span>${p.isPlayer ? 'GHOST-01' : p.name}</span><b>${p.kills}</b></div>`;
      panel.innerHTML = `<div class="sp-head"><b>团队对抗 // 3V3</b><span>${formatTime(game.timeLeft)}</span></div>
        <div class="team-score">
          <div class="ts-side alpha"><span class="ts-tag">ALPHA</span><span class="ts-num">${sa}</span></div>
          <span class="ts-vs">VS</span>
          <div class="ts-side bravo"><span class="ts-tag">BRAVO</span><span class="ts-num">${sb}</span></div>
        </div>
        <div class="team-bars"><i class="tb-a"><b style="width:${(sa / total) * 100}%"></b></i><i class="tb-b"><b style="width:${(sb / total) * 100}%"></b></i></div>
        <div class="team-lists">
          <div class="team-col alpha"><div class="tc-title">我方小队</div>${alpha.map((p) => row(p, 'alpha')).join('')}</div>
          <div class="team-col bravo"><div class="tc-title">敌方小队</div>${bravo.map((p) => row(p, 'bravo')).join('')}</div>
        </div>`;
      return;
    }
    const all = [game.playerEntity, ...game.bots].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.headshots - a.headshots);
    const myRank = all.findIndex((p) => p.isPlayer) + 1;
    const sig = `ffa|${all.map((p) => `${p.kills}.${p.deaths}`).join(',')}`;
    if (sig === this.scoreSig) return;
    this.scoreSig = sig;
    panel.innerHTML = `<div class="sp-head"><b>大乱斗 // 实时排行</b><span>你第 ${myRank} 名</span></div>
      ${all.map((p, i) => `<div class="sp-row ${p.isPlayer ? 'me' : ''}">
        <span class="sp-rank">${pad2(i + 1)}</span>
        <span class="sp-name" style="${p.isPlayer ? '' : `color:${p.color}`}">${p.isPlayer ? 'GHOST-01（你）' : p.name}</span>
        <span class="sp-kd">${p.deaths} 死</span>
        <span class="sp-kills">${p.kills}</span>
      </div>`).join('')}`;
  }

  // ================= 触屏按键布局调整（游戏内拖动按钮） =================
  // 应用自定义布局：x/y 为视口宽高比例（适配横竖屏），s 为缩放（0.7~1.4）
  applyTouchLayout(layout = this.settings.touchLayout || {}) {
    const map = layout || {};
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    for (const def of TOUCH_CONTROLS) {
      const el = document.querySelector(def.sel);
      if (!el) continue;
      const entry = map[def.id];
      if (entry && Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
        const s = clamp(Number(entry.s) || 1, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE);
        const o = entry.o != null ? clamp(Number(entry.o) || 1, TOUCH_LAYOUT_MIN_OPACITY, 1) : 1;
        el.style.transformOrigin = 'left top';
        const w = el.offsetWidth * s;
        const h = el.offsetHeight * s;
        const left = clamp(entry.x * vw, 0, Math.max(0, vw - w));
        const top = clamp(entry.y * vh, 0, Math.max(0, vh - h));
        el.style.left = `${Math.round(left)}px`;
        el.style.top = `${Math.round(top)}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.transform = 'none';
        el.style.scale = s === 1 ? '' : String(s);
        el.style.opacity = o >= 0.999 ? '' : String(o);
      } else {
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
        el.style.transform = '';
        el.style.scale = '';
        el.style.opacity = '';
        el.style.transformOrigin = '';
      }
    }
  }

  _setControlPx(el, id, left, top, s) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = clamp(Number(s) || 1, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE);
    const prev = this._editLayout[id];
    const op = prev && prev.o != null ? clamp(Number(prev.o) || 1, TOUCH_LAYOUT_MIN_OPACITY, 1) : 1;
    el.style.transformOrigin = 'left top';
    el.style.scale = scale === 1 ? '' : String(scale);
    const w = el.offsetWidth * scale;
    const h = el.offsetHeight * scale;
    const x = clamp(left, 0, Math.max(0, vw - w));
    const y = clamp(top, 0, Math.max(0, vh - h));
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = 'none';
    this._editLayout[id] = { x: +(x / vw).toFixed(4), y: +(y / vh).toFixed(4), s: +scale.toFixed(2), o: +op.toFixed(2) };
    return { x, y, s: scale };
  }

  enterTouchLayoutEdit(from = 'menu') {
    if (this.layoutEditing) return;
    this.layoutEditing = true;
    this._layoutFrom = from;
    this._selectedControl = null;
    this._selectedDef = null;
    this._drag = null;
    this._editLayout = JSON.parse(JSON.stringify(this.settings.touchLayout || {}));
    document.body.classList.add('layout-editing');
    $('touch-layout-editor')?.classList.remove('hidden');
    if (from === 'menu') {
      $('menu')?.classList.add('hidden');
      $('pause')?.classList.add('hidden');
      $('results')?.classList.add('hidden');
      $('hud')?.classList.remove('hidden');
    } else if (from === 'pause') {
      $('pause')?.classList.add('hidden');
    }
    for (const def of TOUCH_CONTROLS) {
      const el = document.querySelector(def.sel);
      if (el) {
        el.classList.add('layout-control');
        el.dataset.layoutId = def.id;
      }
    }
    this.applyTouchLayout(this._editLayout);
    $('hud')?.addEventListener('pointerdown', this._onLayoutPointerDown, true);
    window.addEventListener('pointermove', this._onLayoutPointerMove, true);
    window.addEventListener('pointerup', this._onLayoutPointerUp, true);
    window.addEventListener('pointercancel', this._onLayoutPointerUp, true);
    this._updateLayoutToolbar();
  }

  _onLayoutPointerDown(e) {
    if (!this.layoutEditing) return;
    const el = e.target?.closest?.('.layout-control');
    if (!el) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const id = el.dataset.layoutId;
    const def = TOUCH_CONTROLS.find((c) => c.id === id);
    if (!def) return;
    this._selectControl(el, def);
    const rect = el.getBoundingClientRect();
    const cur = this._editLayout[id];
    const s = clamp(Number(cur?.s) || 1, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE);
    const base = this._setControlPx(el, id, rect.left, rect.top, s);
    this._drag = { el, def, id, pointerId: e.pointerId, offsetX: e.clientX - base.x, offsetY: e.clientY - base.y };
  }

  _onLayoutPointerMove(e) {
    const d = this._drag;
    if (!this.layoutEditing || !d || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    const cur = this._editLayout[d.id];
    const s = clamp(Number(cur?.s) || 1, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE);
    this._setControlPx(d.el, d.id, e.clientX - d.offsetX, e.clientY - d.offsetY, s);
  }

  _onLayoutPointerUp(e) {
    if (!this._drag || e.pointerId !== this._drag.pointerId) return;
    this._drag = null;
    this._updateLayoutToolbar();
  }

  _selectControl(el, def) {
    if (this._selectedControl && this._selectedControl !== el) this._selectedControl.classList.remove('selected-control');
    this._selectedControl = el;
    this._selectedDef = def;
    el.classList.add('selected-control');
    this._updateLayoutToolbar();
  }

  _updateLayoutToolbar() {
    const nameEl = $('tle-selected-name');
    const down = $('tle-size-down');
    const up = $('tle-size-up');
    const opEl = $('tle-opacity');
    const opVal = $('tle-opacity-val');
    const def = this._selectedDef && this._selectedControl ? this._selectedDef : null;
    const entry = def ? this._editLayout[def.id] : null;
    const s = def ? clamp(Number(entry?.s) || 1, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE) : 1;
    const o = def ? clamp(entry && entry.o != null ? Number(entry.o) : 1, TOUCH_LAYOUT_MIN_OPACITY, 1) : 1;
    if (nameEl) nameEl.textContent = def ? `${def.label} · ${Math.round(s * 100)}%` : '未选中（点按钮）';
    if (down) down.disabled = !def || s <= TOUCH_LAYOUT_MIN_SCALE + 0.001;
    if (up) up.disabled = !def || s >= TOUCH_LAYOUT_MAX_SCALE - 0.001;
    if (opEl) {
      opEl.disabled = !def;
      opEl.value = String(Math.round(o * 100));
    }
    if (opVal) opVal.textContent = `${Math.round(o * 100)}%`;
  }

  // 调整当前选中按钮的透明度（20%~100%）
  setSelectedOpacity(value) {
    const el = this._selectedControl;
    const def = this._selectedDef;
    if (!this.layoutEditing || !el || !def) return;
    const o = clamp(Math.round((Number(value) || 1) * 100) / 100, TOUCH_LAYOUT_MIN_OPACITY, 1);
    let entry = this._editLayout[def.id];
    if (!entry) {
      // 尚未移动/缩放的按钮：先记录当前位置，再应用透明度
      const rect = el.getBoundingClientRect();
      this._setControlPx(el, def.id, rect.left, rect.top, 1);
      entry = this._editLayout[def.id];
    }
    entry.o = o;
    el.style.opacity = o >= 0.999 ? '' : String(o);
    this._updateLayoutToolbar();
  }

  adjustSelectedSize(delta) {
    const el = this._selectedControl;
    const def = this._selectedDef;
    if (!this.layoutEditing || !el || !def) return;
    const cur = this._editLayout[def.id];
    const s0 = clamp(Number(cur?.s) || 1, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE);
    const s = clamp(Math.round((s0 + delta) * 10) / 10, TOUCH_LAYOUT_MIN_SCALE, TOUCH_LAYOUT_MAX_SCALE);
    if (Math.abs(s - s0) < 0.001) return;
    const rect = el.getBoundingClientRect();
    this._setControlPx(el, def.id, rect.left, rect.top, s);
    this._updateLayoutToolbar();
  }

  resetTouchLayoutEdit() {
    if (!this.layoutEditing) return;
    this._editLayout = {};
    this._drag = null;
    this.applyTouchLayout({});
    if (this._selectedControl) this._selectedControl.classList.remove('selected-control');
    this._selectedControl = null;
    this._selectedDef = null;
    this._updateLayoutToolbar();
  }

  saveTouchLayoutEdit() {
    if (!this.layoutEditing) return;
    const layout = {};
    for (const [id, e] of Object.entries(this._editLayout)) {
      if (e && Number.isFinite(e.x) && Number.isFinite(e.y)) {
        layout[id] = { x: e.x, y: e.y, s: e.s || 1, o: e.o != null ? e.o : 1 };
      }
    }
    this.settings.touchLayout = layout;
    this.callbacks.onTouchLayoutChange?.(layout);
    this._finishTouchLayoutEdit(layout);
  }

  cancelTouchLayoutEdit() {
    if (!this.layoutEditing) return;
    this._finishTouchLayoutEdit(this.settings.touchLayout || {});
  }

  _finishTouchLayoutEdit(layout) {
    this.layoutEditing = false;
    this._drag = null;
    if (this._selectedControl) this._selectedControl.classList.remove('selected-control');
    this._selectedControl = null;
    this._selectedDef = null;
    document.body.classList.remove('layout-editing');
    $('touch-layout-editor')?.classList.add('hidden');
    $('hud')?.removeEventListener('pointerdown', this._onLayoutPointerDown, true);
    window.removeEventListener('pointermove', this._onLayoutPointerMove, true);
    window.removeEventListener('pointerup', this._onLayoutPointerUp, true);
    window.removeEventListener('pointercancel', this._onLayoutPointerUp, true);
    for (const def of TOUCH_CONTROLS) {
      const el = document.querySelector(def.sel);
      if (el) el.classList.remove('layout-control', 'selected-control');
    }
    this.applyTouchLayout(layout);
    if (this._layoutFrom === 'menu') {
      this.showMenu();
    } else if (this._layoutFrom === 'pause') {
      if (this.game) this.showPause(this.game.mode);
    }
    this._layoutFrom = null;
  }

  setTouchMode(on) {
    this.touchMode = on;
    document.body.classList.toggle('touch-mode', on);
    const kbBtn = $('btn-open-keybinds');
    if (kbBtn) kbBtn.textContent = on ? '按键布局' : '键位调整';
    if (this.layoutEditing && !on) this._finishTouchLayoutEdit(this.settings.touchLayout || {});
    this.applyTouchLayout();
  }
}
