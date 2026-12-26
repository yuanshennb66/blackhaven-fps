import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
for (const cfg of [
  { name: 'gpu-default', args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] },
  { name: 'swiftshader', args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] },
]) {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: cfg.args });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  try {
    await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
  } catch (e) { console.log(cfg.name, 'BOOT FAIL', errs); await browser.close(); continue; }
  await page.waitForTimeout(1000);
  const info = await page.evaluate(() => {
    const b = window.__BH__, r = b.renderer, gl = r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a';
    const oldAuto = r.info.autoReset; r.info.autoReset = false; r.info.reset();
    r.render(b.scene, b.camera);
    const stats = { calls: r.info.render.calls, tris: r.info.render.triangles, points: r.info.render.points };
    r.info.autoReset = oldAuto;
    let meshes = 0, mats = new Set(), shadowCasters = 0;
    b.scene.traverse((o) => { if (o.isMesh) { meshes++; if (o.castShadow) shadowCasters++; const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => m && mats.add(m.uuid)); } });
    return { rendererName, stats, meshes, mats: mats.size, shadowCasters, dpr: r.getPixelRatio(), size: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
  });
  console.log(cfg.name, JSON.stringify(info));
  // measure real fps in training mode for 2.5s
  await page.evaluate(() => window.__BH__.startMode('training'));
  await page.waitForFunction(() => window.__BH__.state === 'playing', { timeout: 10000 });
  const fpsInfo = await page.evaluate(() => new Promise((resolve) => {
    let frames = 0; const t0 = performance.now();
    const tick = () => { frames++; if (performance.now() - t0 > 2500) resolve({ fps: +(frames / ((performance.now() - t0) / 1000)).toFixed(1), gameFps: +window.__BH__.game.fps.toFixed(1), calls: window.__BH__.renderer.info.render.calls }); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }));
  console.log(cfg.name, 'FPS', JSON.stringify(fpsInfo), 'errs', errs.join('|') || 'none');
  await browser.close();
}
