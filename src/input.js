// 键鼠 + 触控输入统一管理
import { DEFAULT_KEYBINDS } from './config.js';

export class Input {
  constructor() {
    this.keys = new Set();
    this.justPressed = new Set();
    this.bindings = { ...DEFAULT_KEYBINDS };
    this.codeToAction = {};
    this._rebuildActionMap();
    this.actions = [];
    this.fireDown = false;
    this.firePressed = false;
    this.adsDown = false;
    this.dragLook = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.wheel = 0;
    this.moveX = 0;
    this.moveY = 0;
    this.touchMode = false;
    this.pointerLocked = false;
    this.dragLook = false;
    this.enabled = false;
    this.canvas = null;
    this.dom = {};
    this.onEscape = null;
    this.onPointerUnlock = null;
    this.onTouchDetected = null;

    this.joyPointer = null;
    this.joyCenter = { x: 0, y: 0 };
    this.joyRadius = 52;
    this.lookPointer = null;
    this.lookLast = { x: 0, y: 0 };
    this.firePointer = null;
    this.adsPointer = null;
    // 触屏开镜：短按切换持续开镜（锁定），按住时可直接拖动瞄准
    this.adsLocked = false;
    this.adsHold = null;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._onBlur = this._onBlur.bind(this);
  }

  attach(canvas, dom) {
    this.canvas = canvas;
    this.dom = dom || {};
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && this.onTouchDetected) this.onTouchDetected();
    }, { passive: true });
    this._bindTouch();
  }

  _onKeyDown(e) {
    const code = e.code;
    if (this.enabled) {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
      // 防止 F5 / Ctrl+R 等默认行为在自定义键位时干扰对局（仅拦截被绑定的功能键）
      const act = this.codeToAction[code];
      if (act === 'reload' && (e.ctrlKey || e.metaKey)) e.preventDefault();
    }
    if (e.repeat) return;
    this.keys.add(code);
    this.justPressed.add(code);
    if (code === 'Escape' && this.onEscape) this.onEscape();
  }

  _onKeyUp(e) {
    this.keys.delete(e.code);
  }

  _onBlur() {
    this.keys.clear();
    this.fireDown = false;
    this.releaseAds();
    this.dragLook = false;
    this.moveX = 0;
    this.moveY = 0;
    this._resetJoystick();
  }

  // 松开/取消开镜（含触屏锁定开镜状态）
  releaseAds() {
    this.adsDown = false;
    this.adsPointer = null;
    this.adsLocked = false;
    this.adsHold = null;
    if (this.dom && this.dom.btnAds) this.dom.btnAds.classList.remove('pressed', 'locked');
  }

  _onMouseMove(e) {
    if (!this.enabled) return;
    if (this.pointerLocked || this.dragLook) {
      this.lookDX += e.movementX || 0;
      this.lookDY += e.movementY || 0;
    }
  }

  _onMouseDown(e) {
    if (!this.enabled) return;
    if (this.pointerLocked) {
      if (e.button === 0) {
        this.fireDown = true;
        this.firePressed = true;
      } else if (e.button === 2) {
        this.adsDown = true;
      }
      return;
    }
    // 指针锁定不可用时的降级方案：在画布上按住左键拖动可同时瞄准与开火
    if (this.touchMode || e.target !== this.canvas) return;
    if (e.button === 0) {
      this.dragLook = true;
      this.fireDown = true;
      this.firePressed = true;
    } else if (e.button === 2) {
      this.adsDown = true;
    }
  }

  _onMouseUp(e) {
    if (e.button === 0) {
      this.fireDown = false;
      this.dragLook = false;
    } else if (e.button === 2) this.adsDown = false;
  }

  _onWheel(e) {
    if (!this.enabled || !this.pointerLocked) return;
    e.preventDefault();
    this.wheel += e.deltaY;
  }

  _onPointerLockChange() {
    const locked = document.pointerLockElement === this.canvas;
    const was = this.pointerLocked;
    this.pointerLocked = locked;
    if (!locked) {
      this.fireDown = false;
      this.releaseAds();
      if (was && this.enabled && this.onPointerUnlock) this.onPointerUnlock();
    }
  }

  requestLock() {
    if (!this.canvas || this.touchMode) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {
      // 某些环境不支持指针锁定，保持可操作
    }
  }

  exitLock() {
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (e) { /* ignore */ }
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.clear();
  }

  setTouchMode(on) {
    this.touchMode = on;
    document.body.classList.toggle('touch-mode', on);
    if (!on) {
      this.fireDown = false;
      this.releaseAds();
      this.moveX = 0;
      this.moveY = 0;
      this._resetJoystick();
    }
  }

  clear() {
    this.keys.clear();
    this.justPressed.clear();
    this.actions.length = 0;
    this.fireDown = false;
    this.firePressed = false;
    this.releaseAds();
    this.dragLook = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.wheel = 0;
    this.moveX = 0;
    this.moveY = 0;
    this.joyPointer = null;
    this.lookPointer = null;
    this.firePointer = null;
    this._resetJoystick();
  }

  consume(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  isDown(code) {
    return this.keys.has(code);
  }

  // ================= 键位重绑定 =================
  _rebuildActionMap() {
    this.codeToAction = {};
    for (const [action, code] of Object.entries(this.bindings)) {
      if (code) this.codeToAction[code] = action;
    }
  }

  setBindings(map) {
    this.bindings = { ...DEFAULT_KEYBINDS, ...(map || {}) };
    this._rebuildActionMap();
  }

  keyOf(action) {
    return this.bindings[action] || DEFAULT_KEYBINDS[action];
  }

  isActionDown(action, extraCodes = []) {
    const code = this.keyOf(action);
    if (code && this.keys.has(code)) return true;
    for (const c of extraCodes) if (this.keys.has(c)) return true;
    return false;
  }

  consumeKey(action, extraCodes = []) {
    const code = this.keyOf(action);
    if (code && this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    for (const c of extraCodes) {
      if (this.justPressed.has(c)) {
        this.justPressed.delete(c);
        return true;
      }
    }
    return false;
  }

  consumeAction() {
    return this.actions.shift() || null;
  }

  consumeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  consumeLook() {
    const dx = this.lookDX;
    const dy = this.lookDY;
    this.lookDX = 0;
    this.lookDY = 0;
    return { dx, dy };
  }

  consumeFirePress() {
    const f = this.firePressed;
    this.firePressed = false;
    return f;
  }

  queueAction(a) {
    this.actions.push(a);
  }

  _resetJoystick() {
    if (this.dom.joystickKnob) this.dom.joystickKnob.style.transform = 'translate(0px, 0px)';
    if (this.dom.joystick) this.dom.joystick.classList.remove('active');
  }

  // ================= 触控 =================
  _bindTouch() {
    const { joystick, joystickKnob, lookZone } = this.dom;
    if (joystick && joystickKnob) {
      const updateJoy = (e) => {
        const dx = e.clientX - this.joyCenter.x;
        const dy = e.clientY - this.joyCenter.y;
        const len = Math.hypot(dx, dy);
        const r = this.joyRadius;
        const k = len > r ? r / len : 1;
        const px = dx * k;
        const py = dy * k;
        joystickKnob.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
        let nx = px / r;
        let ny = -py / r;
        const mag = Math.hypot(nx, ny);
        if (mag < 0.12) {
          nx = 0;
          ny = 0;
        } else {
          // 重新映射死区，保证小幅度推动也能移动
          const scaled = (mag - 0.12) / 0.88;
          nx = (nx / mag) * scaled;
          ny = (ny / mag) * scaled;
        }
        this.moveX = Math.max(-1, Math.min(1, nx));
        this.moveY = Math.max(-1, Math.min(1, ny));
      };
      joystick.addEventListener('pointerdown', (e) => {
        if (!this.touchMode || !this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.joyPointer !== null) return;
        this.joyPointer = e.pointerId;
        try { joystick.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        const rect = joystick.getBoundingClientRect();
        this.joyCenter.x = rect.left + rect.width / 2;
        this.joyCenter.y = rect.top + rect.height / 2;
        this.joyRadius = Math.max(36, rect.width * 0.36);
        joystick.classList.add('active');
        updateJoy(e);
      });
      joystick.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointer) return;
        e.preventDefault();
        updateJoy(e);
      });
      const endJoy = (e) => {
        if (e.pointerId !== this.joyPointer) return;
        this.joyPointer = null;
        this.moveX = 0;
        this.moveY = 0;
        this._resetJoystick();
      };
      joystick.addEventListener('pointerup', endJoy);
      joystick.addEventListener('pointercancel', endJoy);
    }

    if (lookZone) {
      lookZone.addEventListener('pointerdown', (e) => {
        if (!this.touchMode || !this.enabled) return;
        if (this.lookPointer !== null) return;
        this.lookPointer = e.pointerId;
        this.lookLast.x = e.clientX;
        this.lookLast.y = e.clientY;
        try { lookZone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        lookZone.classList.add('active');
      });
      lookZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.lookPointer) return;
        this.lookDX += e.clientX - this.lookLast.x;
        this.lookDY += e.clientY - this.lookLast.y;
        this.lookLast.x = e.clientX;
        this.lookLast.y = e.clientY;
      });
      const endLook = (e) => {
        if (e.pointerId !== this.lookPointer) return;
        this.lookPointer = null;
        lookZone.classList.remove('active');
      };
      lookZone.addEventListener('pointerup', endLook);
      lookZone.addEventListener('pointercancel', endLook);
    }

    const bindPress = (el, action) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.enabled) return;
        el.classList.add('pressed');
        this.actions.push(action);
      });
      const end = (e) => {
        e.preventDefault();
        el.classList.remove('pressed');
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('pointerleave', (e) => { if (e.buttons === 0) el.classList.remove('pressed'); });
    };
    bindPress(this.dom.btnJump, 'jump');
    bindPress(this.dom.btnCrouch, 'crouch');
    bindPress(this.dom.btnReload, 'reload');
    bindPress(this.dom.btnInspect, 'inspect');
    bindPress(this.dom.btnKnife, 'knife');
    bindPress(this.dom.btnThrow, 'throw');
    bindPress(this.dom.btnShop, 'shop');
    bindPress(this.dom.btnScore, 'scoreboard');
    bindPress(this.dom.btnPause, 'pause');
    (this.dom.weaponButtons || []).forEach((btn) => {
      bindPress(btn, `slot:${btn.dataset.slot || btn.dataset.category || btn.dataset.weapon}`);
    });

    const bindHold = (el, kind) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.enabled) return;
        if (kind === 'ads') {
          // 触屏瞄准键：点按一下 = 持续开镜（锁定），再点一下退出；
          // 按住 = 临时开镜，按住期间可直接在按钮上拖动瞄准；也可用另一只手指在屏幕任意空白处划屏
          if (this.adsLocked && !this.adsHold) {
            this.releaseAds();
            return;
          }
          this.adsPointer = e.pointerId;
          this.adsDown = true;
          this.adsHold = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, t0: performance.now(), moved: 0 };
          el.classList.add('pressed');
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          return;
        }
        el.classList.add('pressed');
        if (kind === 'fire') {
          this.firePointer = e.pointerId;
          this.fireDown = true;
          this.firePressed = true;
        }
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      });
      el.addEventListener('pointermove', (e) => {
        if (kind !== 'ads') return;
        const h = this.adsHold;
        if (!h || h.pointerId !== e.pointerId) return;
        e.preventDefault();
        const dx = e.clientX - h.lastX;
        const dy = e.clientY - h.lastY;
        h.lastX = e.clientX;
        h.lastY = e.clientY;
        h.moved += Math.hypot(dx, dy);
        // 按住瞄准键拖动 → 直接转动视角
        this.lookDX += dx;
        this.lookDY += dy;
      });
      const release = (e) => {
        e.preventDefault();
        if (kind === 'ads') {
          const h = this.adsHold;
          if (!h || h.pointerId !== e.pointerId) return;
          el.classList.remove('pressed');
          this.adsHold = null;
          const dur = performance.now() - h.t0;
          if (e.type !== 'pointercancel' && dur < 200 && h.moved < 12) {
            // 短按 → 切换为锁定开镜，松开手指后仍保持开镜，可自由划屏
            this.adsLocked = true;
            this.adsDown = true;
            this.adsPointer = null;
            el.classList.add('locked');
          } else {
            this.adsPointer = null;
            this.adsDown = false;
            this.adsLocked = false;
            el.classList.remove('locked');
          }
          return;
        }
        el.classList.remove('pressed');
        if (kind === 'fire' && this.firePointer === e.pointerId) {
          this.firePointer = null;
          this.fireDown = false;
        }
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
    };
    bindHold(this.dom.btnFire, 'fire');
    bindHold(this.dom.btnAds, 'ads');
  }
}
