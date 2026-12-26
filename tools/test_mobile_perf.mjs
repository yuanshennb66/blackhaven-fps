// 手机端回归测试：进入对局自动全屏 + 横屏锁定、画质自动降档、渲染与 HUD 流畅度优化
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.BH_URL || 'http://127.0.0.1:8080/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

// 在页面加载前注入全屏 / 横屏锁定探针（避免无头浏览器真实全屏改变视口）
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
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      Object.defineProperty(screen.orientation, 'lock', { value: lockFn, configurable: true });
    } else {
      Object.defineProperty(screen, 'orientation', { value: { lock: lockFn, unlock: () => {} }, configurable: true });
    }
  } catch (e) {
    try { Object.defineProperty(Screen.prototype, 'orientation', { value: { lock: lockFn, unlock: () => {} }, configurable: true }); } catch (e2) { window.__LOCK_STUB_ERR = String(e2); }
  }
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });

// ================= 1. 桌面端：保持高清画质、不触发全屏横屏 =================
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(initProbe);
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
  await page.waitForTimeout(400);
  const d = await page.evaluate(() => {
    const b = window.__BH__;
    return {
      mobile: b.isMobileDevice, quality: b.settings.quality, touch: b.input.touchMode,
      antialias: b.renderer.getContext().getContextAttributes().antialias,
      autoUpdate: b.renderer.shadowMap.autoUpdate, shadowType: b.renderer.shadowMap.type, pcfSoft: b.THREE.PCFSoftShadowMap,
      pr: b.renderer.getPixelRatio(),
    };
  });
  check('桌面端：仍为高清画质 + MSAA 抗锯齿 + 实时阴影自动更新', !d.mobile && d.quality === 'high' && d.antialias === true && d.autoUpdate === true && d.shadowType === d.pcfSoft && d.touch === false, JSON.stringify(d));
  await page.click('#mode-cards .mode-card[data-mode="duel"]');
  await page.click('#btn-deploy');
  await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const calls = await page.evaluate(() => window.__FS_CALLS);
  check('桌面端：开始对局不会请求全屏或锁定横屏', calls.length === 0, JSON.stringify(calls));
  check('桌面端无页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  await ctx.close();
}

// ================= 2. 安卓手机横屏：自动降档 + 自动全屏横屏 + 流畅度优化 =================
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: ANDROID_UA });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(initProbe);
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const b = window.__BH__;
    const card = document.querySelector('.hud-card');
    return {
      mobile: b.isMobileDevice, quality: b.settings.quality, touch: b.input.touchMode,
      mem: navigator.deviceMemory || null, cores: navigator.hardwareConcurrency || null,
      antialias: b.renderer.getContext().getContextAttributes().antialias,
      autoUpdate: b.renderer.shadowMap.autoUpdate, shadowType: b.renderer.shadowMap.type,
      pcf: b.THREE.PCFShadowMap, pr: b.renderer.getPixelRatio(), dpr: window.devicePixelRatio,
      backdrop: card ? getComputedStyle(card).backdropFilter || getComputedStyle(card).webkitBackdropFilter : 'n/a',
      hint: getComputedStyle(document.getElementById('rotate-hint')).display,
      lockStubErr: window.__LOCK_STUB_ERR || null,
    };
  });
  check('手机端首次进入：自动选择均衡/流畅画质档位（不再默认高清）', m.mobile && m.touch && ['balanced', 'low'].includes(m.quality), JSON.stringify({ q: m.quality, mem: m.mem, cores: m.cores }));
  check('手机端渲染优化：关闭 MSAA、像素比受限（≤1.25）、使用轻量 PCF 阴影且隔帧更新', m.antialias === false && m.pr <= 1.26 && m.shadowType === m.pcf && m.autoUpdate === false, JSON.stringify({ aa: m.antialias, pr: m.pr, dpr: m.dpr, shadow: m.shadowType, auto: m.autoUpdate }));
  check('手机端 HUD 关闭毛玻璃滤镜（降低 GPU 合成开销）', m.backdrop === 'none', String(m.backdrop));
  check('手机横屏下不显示旋转提示', m.hint === 'none', String(m.hint));

  // 点击一打一开始 → 自动请求全屏并锁定横屏
  await page.locator('#mode-cards .mode-card[data-mode="duel"]').tap();
  await page.waitForTimeout(150);
  await page.locator('#btn-deploy').tap();
  await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.modeId === 'duel', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const calls = await page.evaluate(() => window.__FS_CALLS);
  const fsIdx = calls.findIndex((c) => c.type === 'fullscreen');
  const lockIdx = calls.findIndex((c) => c.type === 'lock');
  check('手机端开始对局：自动请求全屏并调用横屏锁定 screen.orientation.lock("landscape")', fsIdx === 0 && lockIdx > fsIdx && calls[lockIdx].o === 'landscape', JSON.stringify(calls));

  // 小地图 / 罗盘重绘节流 + 帧率统计
  const perf = await page.evaluate(async () => {
    const b = window.__BH__; const ui = b.ui;
    let mapN = 0, compN = 0;
    const om = ui._drawMinimap.bind(ui); const oc = ui._drawCompass.bind(ui);
    ui._drawMinimap = (g) => { mapN++; om(g); };
    ui._drawCompass = (g) => { compN++; oc(g); };
    const t0 = performance.now();
    let frames = 0;
    await new Promise((resolve) => {
      const loop = () => { frames++; if (performance.now() - t0 < 1500) requestAnimationFrame(loop); else resolve(); };
      requestAnimationFrame(loop);
    });
    const sec = (performance.now() - t0) / 1000;
    ui._drawMinimap = om; ui._drawCompass = oc;
    return { mapN, compN, fps: +(frames / sec).toFixed(1), state: b.state };
  });
  check('手机端小地图/罗盘降频重绘（小地图 ≤ 22 次/秒，罗盘 ≤ 38 次/秒，仍持续刷新）', perf.mapN > 3 && perf.mapN <= 34 && perf.compN > 6 && perf.compN <= 58, JSON.stringify(perf));
  check('手机端对局稳定渲染（帧率 > 20 且无中断）', perf.fps > 20, `fps=${perf.fps}`);

  // 用户手动切回高清画质时仍遵循用户选择，同时保留移动端阴影节流
  const q = await page.evaluate(() => {
    const b = window.__BH__;
    b.settings.quality = 'high'; b.applySettings();
    return { quality: b.settings.quality, pr: b.renderer.getPixelRatio(), auto: b.renderer.shadowMap.autoUpdate, enabled: b.renderer.shadowMap.enabled };
  });
  check('手机端手动切高清：应用高清档位但阴影仍隔帧更新', q.quality === 'high' && q.pr > 1.2 && q.pr <= 1.6 && q.auto === false && q.enabled === true, JSON.stringify(q));
  check('安卓手机端无页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.screenshot({ path: 'tools/shots/140_mobile_perf.png' });
  await ctx.close();
}

// ================= 3. 手机竖屏：提示可见，开始对局仍自动全屏 + 横屏锁定 =================
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
  const page = await ctx.newPage();
  await page.addInitScript(initProbe);
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
  await page.waitForTimeout(400);
  const hint = await page.evaluate(() => { const el = document.getElementById('rotate-hint'); return { disp: getComputedStyle(el).display, text: el.textContent }; });
  check('手机竖屏：显示自动横屏提示文案', hint.disp !== 'none' && hint.text.includes('横屏'), JSON.stringify(hint));
  await page.locator('#btn-deploy').tap();
  await page.waitForFunction(() => window.__BH__.state === 'playing', null, { timeout: 15000 });
  await page.waitForTimeout(350);
  const calls = await page.evaluate(() => window.__FS_CALLS);
  check('手机竖屏开始对局：同样自动请求全屏 + 锁定横屏', calls.some((c) => c.type === 'fullscreen') && calls.some((c) => c.type === 'lock' && c.o === 'landscape'), JSON.stringify(calls));
  await ctx.close();
}

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== MOBILE PERF RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
