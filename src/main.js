import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import './styles.css';
import { DEFAULT_SETTINGS, DEFAULT_KEYBINDS, DEFAULT_LOADOUT, QUALITY_PRESETS, MODES } from './config.js';
import { formatKey } from './utils.js';
import { World } from './world.js';
import { Dust2World, loadDustModules } from './dust2.js';
import { DuelWorld } from './duel.js';
import { ViewModel } from './viewmodel.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Game } from './game.js';

const STORAGE_KEY = 'blackhaven_settings_v1';

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        keybinds: { ...DEFAULT_KEYBINDS, ...(parsed.keybinds || {}) },
        loadout: { ...DEFAULT_LOADOUT, ...(parsed.loadout || {}) },
      };
    }
  } catch (e) { /* ignore */ }
  return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS }, loadout: { ...DEFAULT_LOADOUT } };
}

function saveSettings(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
}

function fatalError(msg) {
  const el = document.getElementById('fatal-error');
  if (el) {
    el.textContent = `启动失败\n\n${msg}\n\n请刷新页面重试，或更换支持 WebGL 2 的现代浏览器（Chrome / Edge / Safari）。`;
    el.classList.remove('hidden');
  }
  document.getElementById('loading')?.classList.add('hidden');
}

async function boot() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const ui0 = {
    setLoading(pct, text) {
      const fill = document.getElementById('loading-bar-fill');
      if (fill) fill.style.width = `${pct}%`;
      const st = document.getElementById('loading-status');
      if (st && text) st.textContent = text;
    },
  };

  // 设备与网络能力探测：移动端自动使用更省性能的渲染配置
  const coarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  const mobileUA = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent || '');
  const isMobileDevice = coarse || mobileUA;
  let hasSavedSettings = false;
  try { hasSavedSettings = !!localStorage.getItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  const settings = loadSettings();
  // 手机首次进入默认使用「均衡 / 流畅」档位（用户手动改过画质后以用户设置为准）
  if (isMobileDevice && !hasSavedSettings) {
    const mem = navigator.deviceMemory;
    const cores = navigator.hardwareConcurrency;
    const saveData = !!(navigator.connection && navigator.connection.saveData);
    const lowEnd = (mem && mem <= 4) || (cores && cores <= 4) || saveData;
    settings.quality = lowEnd ? 'low' : 'balanced';
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: !isMobileDevice, alpha: false, stencil: false, powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch (e) {
    fatalError(`WebGL 初始化失败：${e.message || e}`);
    return;
  }
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  // 移动端使用更便宜的阴影过滤，并每两帧更新一次阴影贴图
  renderer.shadowMap.type = isMobileDevice ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = !isMobileDevice;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.08, 440);
  camera.rotation.order = 'YXZ';

  let touchDetected = coarse || mobileUA;
  const touchEnabled = () => settings.touchMode === 'on' || (settings.touchMode === 'auto' && touchDetected);

  let quality = QUALITY_PRESETS[settings.quality] || QUALITY_PRESETS.high;
  let renderScale = 1;
  const minRenderScale = isMobileDevice ? 0.6 : 0.7;
  const applyPixelRatio = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
    renderer.setPixelRatio(Math.max(minRenderScale, dpr * renderScale));
  };
  applyPixelRatio();
  renderer.setSize(window.innerWidth, window.innerHeight);

  ui0.setLoading(12, '正在搭建黑港基地场景…');
  await new Promise((r) => setTimeout(r, 30));

  const audio = new AudioEngine();
  audio.setVolume(settings.volume);

  const baseUrl = import.meta.env.BASE_URL || './';
  const allWorlds = [];
  let portWorld;
  try {
    portWorld = new World(scene, renderer);
    allWorlds.push(portWorld);
  } catch (e) {
    console.error(e);
    fatalError(`场景构建失败：${e.message || e}`);
    return;
  }
  let world = portWorld;
  const worlds = { port: portWorld, dust: null, duel: null };
  // 沙二地图（攻防模式）与一打一竞技场：预加载 sculta 模块并拼装
  let dustModules = null;
  try {
    ui0.setLoading(26, '正在装载沙二地图模块…');
    await new Promise((r) => setTimeout(r, 16));
    dustModules = await loadDustModules(baseUrl, new GLTFLoader());
    worlds.dust = new Dust2World(scene, renderer, dustModules);
    worlds.dust.setActive(false);
    allWorlds.push(worlds.dust);
  } catch (e) {
    console.error('[Dust2] load failed', e);
    worlds.dust = null;
  }
  // 一打一专属小地图（48m × 48m 竞技场）
  if (dustModules) {
    try {
      worlds.duel = new DuelWorld(scene, renderer, dustModules);
      worlds.duel.setActive(false);
      allWorlds.push(worlds.duel);
    } catch (e) {
      console.error('[Duel] load failed', e);
      worlds.duel = null;
    }
  }

  const setWorld = (w) => {
    if (!w) return;
    for (const k of Object.keys(worlds)) if (worlds[k]) worlds[k].setActive(worlds[k] === w);
    world = w;
    scene.fog = new THREE.Fog(w.env.fog, w.env.fogNear, w.env.fogFar);
    scene.background = new THREE.Color(w.env.bg);
    if (game) game.setWorld(w);
    ui.initMinimap(w);
  };

  ui0.setLoading(42, '正在装载 SCULTA 武器模型…');
  await new Promise((r) => setTimeout(r, 20));

  const effects = new Effects(scene);
  let callbacks = {};
  const ui = new UI(audio, callbacks);
  ui.setSettings(settings);
  ui.initMinimap(world);

  const vm = new ViewModel(renderer, audio, {});
  try {
    await vm.load(baseUrl);
  } catch (e) {
    console.error(e);
    fatalError(`武器模型加载失败：${e.message || e}\n请确认 assets/models 下的 GLB 文件完整。`);
    return;
  }

  ui0.setLoading(76, '正在校准弹道、音效与触控界面…');
  await new Promise((r) => setTimeout(r, 20));

  const input = new Input();
  const dom = {
    joystick: document.getElementById('joystick'),
    joystickKnob: document.getElementById('joystick-knob'),
    lookZone: document.getElementById('look-zone'),
    btnFire: document.getElementById('btn-fire'),
    btnAds: document.getElementById('btn-ads'),
    btnJump: document.getElementById('btn-jump'),
    btnCrouch: document.getElementById('btn-crouch'),
    btnReload: document.getElementById('btn-reload'),
    btnInspect: document.getElementById('btn-inspect'),
    btnKnife: document.getElementById('btn-knife'),
    btnThrow: document.getElementById('btn-throw'),
    btnShop: document.getElementById('btn-shop'),
    btnScore: document.getElementById('btn-score'),
    btnPause: document.getElementById('btn-pause'),
    weaponButtons: Array.from(document.querySelectorAll('#mobile-weapon-bar button')),
  };
  input.attach(canvas, dom);
  input.setTouchMode(touchEnabled());
  input.setBindings(settings.keybinds);

  let game;
  const refreshQualityLabel = () => {
    const labels = { high: '高清', balanced: '均衡', low: '流畅' };
    if (game) game.currentQualityLabel = labels[settings.quality] || '';
  };

  let autoShadowOff = false;
  const applyQuality = () => {
    quality = QUALITY_PRESETS[settings.quality] || QUALITY_PRESETS.high;
    renderScale = 1;
    autoShadowOff = false;
    applyPixelRatio();
    renderer.shadowMap.enabled = quality.shadows;
    renderer.shadowMap.autoUpdate = !isMobileDevice;
    renderer.shadowMap.needsUpdate = true;
    for (const w of allWorlds) if (w) w.setQuality(quality, renderer);
    scene.traverse((o) => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m) m.needsUpdate = true; }
      }
    });
    refreshQualityLabel();
  };

  const applyTouch = () => {
    const on = touchEnabled();
    input.setTouchMode(on);
    ui.setTouchMode(on);
    const note = document.getElementById('menu-input-note');
    if (note) note.textContent = on ? '触屏模式已启用 · 左侧摇杆移动 · 右侧滑动瞄准 · 点击开始部署' : '键鼠 / 触屏双端支持 · 点击开始后自动锁定鼠标';
    if (on) input.exitLock();
  };

  const applySettings = () => {
    audio.setVolume(settings.volume);
    applyQuality();
    applyTouch();
  };

  // ===== 移动端：进入对局时自动全屏并锁定横屏 =====
  const lockLandscape = () => {
    try {
      const so = screen.orientation || screen.msOrientation;
      if (so && typeof so.lock === 'function') {
        const p = so.lock('landscape');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (e) { /* 浏览器不支持方向锁定（如 iOS Safari）时忽略 */ }
  };
  const enterMobileLandscape = () => {
    if (!input.touchMode) return;
    const el = document.documentElement;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) { lockLandscape(); return; }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { lockLandscape(); return; }
    try {
      const p = req.call(el, { navigationUI: 'hide' });
      if (p && typeof p.then === 'function') {
        p.then(lockLandscape).catch(() => lockLandscape());
      } else {
        lockLandscape();
      }
    } catch (e) { lockLandscape(); }
  };

  const startMode = (modeId) => {
    audio.init();
    audio.setVolume(settings.volume);
    ui.closeAllModals();
    const mode = MODES[modeId] || MODES.ffa;
    // 攻防模式使用沙二地图，一打一使用 48m 紧凑竞技场，其余模式使用黑港地图
    let targetWorld = worlds.port;
    if (mode.map === 'dust2' && worlds.dust) targetWorld = worlds.dust;
    else if (mode.map === 'duel' && worlds.duel) targetWorld = worlds.duel;
    setWorld(targetWorld);
    game.startMatch(mode.id);
    if (input.touchMode) enterMobileLandscape();
    else input.requestLock();
  };

  const resumeGame = () => {
    if (ui.layoutEditing) return;
    audio.init();
    ui.closeAllModals();
    if (game.resume()) {
      if (!input.touchMode) input.requestLock();
    }
  };

  const pauseGame = () => {
    if (game.state !== 'playing') return;
    if (ui.anyModalOpen()) return;
    game.pause();
  };

  callbacks.onDeploy = (modeId) => startMode(modeId);
  callbacks.onResume = () => resumeGame();
  callbacks.onRestart = () => startMode(game.modeId);
  callbacks.onEndTraining = () => game.endTraining();
  callbacks.onToMenu = () => {
    ui.closeAllModals();
    ui.hidePause();
    ui.hideResults();
    input.exitLock();
    setWorld(worlds.port);
    game.enterMenu();
  };
  callbacks.onShopBuy = (kind, id) => game.buyItem(kind, id);
  callbacks.onShopClose = () => {
    if (!input.touchMode) input.requestLock();
  };
  callbacks.onLoadoutChange = (partial) => {
    settings.loadout = { ...DEFAULT_LOADOUT, ...(settings.loadout || {}), ...(partial || {}) };
    saveSettings(settings);
    ui.setSettings(settings);
    if (game && (game.state === 'menu' || game.state === 'ended')) {
      game.loadout = game._sanitizeLoadout(settings.loadout);
    }
  };
  callbacks.onPauseRequest = () => pauseGame();
  callbacks.onToggleMute = () => {
    audio.setMuted(!audio.muted);
    if (game.state === 'playing') ui.showKillToast(audio.muted ? '已静音' : '声音开启', `按 ${formatKey(settings.keybinds.mute)} 切换静音`, 'streak');
  };
  callbacks.onTouchDetected = () => {
    if (!touchDetected) {
      touchDetected = true;
      if (settings.touchMode === 'auto') applyTouch();
    }
  };
  // 游戏内触屏按键布局调整：暂停菜单或主菜单进入（拖动屏幕按钮）
  callbacks.onOpenTouchLayout = () => {
    if (!input.touchMode) return;
    if (game.state === 'paused') {
      ui.enterTouchLayoutEdit('pause');
    } else if (game.state === 'menu' || game.state === 'ended') {
      // 从大厅进入时顺便尝试全屏横屏，避免竖屏下调整布局
      enterMobileLandscape();
      ui.enterTouchLayoutEdit('menu');
    }
  };
  callbacks.onTouchLayoutChange = (layout) => {
    settings.touchLayout = layout;
    ui.settings.touchLayout = layout;
    saveSettings(settings);
  };
  callbacks.onSettingsChange = (newSettings) => {
    const prevTouch = settings.touchMode;
    const prevQuality = settings.quality;
    Object.assign(settings, newSettings);
    settings.keybinds = { ...DEFAULT_KEYBINDS, ...(settings.keybinds || {}) };
    input.setBindings(settings.keybinds);
    saveSettings(settings);
    ui.setSettings(settings);
    audio.setVolume(settings.volume);
    if (settings.quality !== prevQuality) applyQuality();
    if (settings.touchMode !== prevTouch) applyTouch();
  };
  callbacks.onResetTraining = () => {
    game.resetTraining();
    resumeGame();
  };
  callbacks.onSettingsClose = () => {};
  callbacks.onWeaponPreview = () => {};
  callbacks.onModeChange = () => {};

  input.onEscape = () => {
    if (ui.layoutEditing) {
      ui.cancelTouchLayoutEdit();
      return;
    }
    if (game.state === 'shop') {
      game.closeShop();
      return;
    }
    if (ui.anyModalOpen()) {
      ui.closeAllModals();
      return;
    }
    if (game.state === 'playing') pauseGame();
    else if (game.state === 'paused') resumeGame();
  };
  input.onPointerUnlock = () => {
    if (game.state === 'playing' && !input.touchMode && !ui.anyModalOpen()) {
      game.pause();
    }
  };

  game = new Game({
    renderer, camera, world, vm, effects, audio, ui, input, settings,
    callbacks: {},
  });
  ui.game = game;
  // 将主流程回调注入 Game 需要的转发
  game.callbacks = callbacks;

  // 画布点击重新锁定鼠标（部分浏览器需要手势）
  canvas.addEventListener('click', () => {
    if (game.state === 'playing' && !input.touchMode && !input.pointerLocked) input.requestLock();
  });
  window.addEventListener('pointerdown', () => { audio.init(); audio.setVolume(settings.volume); }, { once: true });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    vm.resize(w / h);
    renderer.setSize(w, h);
    ui.applyTouchLayout();
  });

  applySettings();
  refreshQualityLabel();
  game.enterMenu();

  // ================= 主循环 =================
  let last = performance.now();
  let fpsSmooth = 60;
  let adaptTimer = 0;
  let adaptFrames = 0;
  let adaptAccum = 0;
  let lowStreak = 0;
  let shadowTick = 0;
  let running = true;

  const frame = (now) => {
    if (!running) return;
    requestAnimationFrame(frame);
    const rawDt = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));
    fpsSmooth = fpsSmooth * 0.92 + (1 / dt) * 0.08;
    game.fps = fpsSmooth;

    // 自适应分辨率：持续低帧率时降低内部渲染分辨率（移动端可降到 0.6）
    adaptTimer += rawDt;
    adaptFrames++;
    adaptAccum += rawDt;
    if (adaptTimer > 2.4) {
      const avgFps = adaptFrames / Math.max(0.001, adaptAccum);
      const lowThreshold = isMobileDevice ? 48 : 44;
      if (avgFps < lowThreshold && renderScale > minRenderScale && settings.quality !== 'low') {
        renderScale = Math.max(minRenderScale, renderScale - (isMobileDevice ? 0.15 : 0.12));
        applyPixelRatio();
        renderer.setSize(window.innerWidth, window.innerHeight);
        lowStreak++;
      } else if (avgFps > 56 && renderScale < 1 && (settings.quality === 'high' || isMobileDevice)) {
        renderScale = Math.min(1, renderScale + 0.05);
        applyPixelRatio();
        renderer.setSize(window.innerWidth, window.innerHeight);
        lowStreak = 0;
      } else if (avgFps >= lowThreshold) {
        lowStreak = 0;
      }
      // 移动端降分辨率后仍持续低帧：自动关闭实时阴影，优先保证操作流畅
      if (isMobileDevice && renderer.shadowMap.enabled && lowStreak >= 2 && avgFps < 36) {
        autoShadowOff = true;
        renderer.shadowMap.enabled = false;
        for (const w of allWorlds) if (w) w.setQuality({ ...quality, shadows: false }, renderer);
        lowStreak = 0;
      }
      adaptTimer = 0;
      adaptFrames = 0;
      adaptAccum = 0;
    }

    // 移动端阴影贴图隔帧更新，减少一半阴影渲染开销
    if (isMobileDevice && renderer.shadowMap.enabled) {
      shadowTick = (shadowTick + 1) % 2;
      if (shadowTick === 0) renderer.shadowMap.needsUpdate = true;
    }

    game.update(dt);
    game.render();
  };

  // 预热一帧再隐藏加载层
  game.update(0.016);
  game.render();
  ui0.setLoading(100, '链路就绪 · 欢迎来到黑港');
  await new Promise((r) => setTimeout(r, 180));
  ui.hideLoading();
  last = performance.now();
  requestAnimationFrame(frame);

  // 调试 / 自动化测试接口
  window.__BH__ = {
    game, worlds, setWorld, vm, input, ui, audio, renderer, camera, scene, effects, settings,
    startMode, pauseGame, resumeGame, applySettings, enterMobileLandscape,
    isMobileDevice, get quality() { return quality; }, get renderScale() { return renderScale; },
    get world() { return world; },
    get state() { return game.state; },
    THREE,
  };
}

window.addEventListener('error', (e) => {
  console.error('[Blackhaven]', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('[Blackhaven] unhandled', e.reason);
});

boot().catch((e) => {
  console.error(e);
  fatalError(e && e.stack ? e.stack : String(e));
});
