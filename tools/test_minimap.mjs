// 小地图视角回归测试：视野扇形与玩家箭头必须指向真实前方（四个朝向 + 斜向 + 沙二地图）
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.BH_URL || 'http://127.0.0.1:8080/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 30000 });

const measure = async (mode, x, z, yaw) => page.evaluate(async ({ mode, x, z, yaw }) => {
  const b = window.__BH__;
  if (b.game.state !== 'playing' || b.game.modeId !== mode) {
    b.startMode(mode);
    await new Promise((r) => setTimeout(r, 600));
  }
  const g = b.game;
  const p = g.player;
  p.pos.set(x, 0, z); p.feetY = 0; p.yaw = yaw; p.pitch = 0; p.vx = 0; p.vz = 0;
  g.debugGod = true;
  await new Promise((r) => setTimeout(r, 160));
  const canvas = document.getElementById('minimap');
  const ctx = canvas.getContext('2d');
  const S = canvas.width;
  const half = b.ui.minimapHalf;
  const px = ((x + half) / (half * 2)) * S;
  const py = ((z + half) / (half * 2)) * S;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  // 在前后各 14px 处采样 5x5 区域的“暖色强度”（R - B），扇形为暖橙色叠加
  const warmth = (cx, cy) => {
    const img = ctx.getImageData(Math.round(cx) - 2, Math.round(cy) - 2, 5, 5).data;
    let s = 0;
    for (let i = 0; i < img.length; i += 4) s += img[i] - img[i + 2];
    return s / (img.length / 4);
  };
  const front = warmth(px + fx * 14, py + fz * 14);
  const back = warmth(px - fx * 14, py - fz * 14);
  // 箭头方向：箭头填充像素集中在前方（距中心 4px 处为亮橙色箭头主体），后方 4.5px 处为缺口应无箭头像素
  const arrowAt = (cx, cy) => {
    const d = ctx.getImageData(Math.round(cx), Math.round(cy), 1, 1).data;
    const r = d[0]; const g2 = d[1]; const bl = d[2];
    return (r > 190 && g2 > 110 && g2 < 215 && bl < 130) ? 1 : 0;
  };
  const arrowFront = arrowAt(px + fx * 4, py + fz * 4);
  const arrowBack = arrowAt(px - fx * 4.5, py - fz * 4.5);
  return { front: +front.toFixed(1), back: +back.toFixed(1), arrowFront, arrowBack };
}, { mode, x, z, yaw });

const cases = [
  ['训练场 · 朝北 (-Z)', 'training', -12, 68, 0, [0, -1]],
  ['训练场 · 朝东 (+X)', 'training', -12, 68, -Math.PI / 2, [1, 0]],
  ['训练场 · 朝南 (+Z)', 'training', -12, 68, Math.PI, [0, 1]],
  ['训练场 · 朝西 (-X)', 'training', -12, 68, Math.PI / 2, [-1, 0]],
  ['训练场 · 斜向东北', 'training', -12, 68, -Math.PI / 4, [0.707, -0.707]],
  ['沙二攻防 · 朝北（T 出生点）', 'attack', 0, 50, 0, [0, -1]],
  ['沙二攻防 · 朝东（A 包点）', 'attack', 38.5, -28, -Math.PI / 2, [1, 0]],
];
for (const [name, mode, x, z, yaw] of cases) {
  const r = await measure(mode, x, z, yaw);
  const ok = r.front > r.back + 4 && r.arrowFront === 1 && r.arrowBack === 0;
  check(`小地图视角：${name}（扇形在前方 / 箭头指向前方）`, ok, JSON.stringify(r));
}
check('无控制台错误', errs.length === 0, errs.slice(0, 2).join(' | '));
await page.evaluate(() => { const g = window.__BH__.game; g.debugGod = false; });
await page.waitForTimeout(200);
await page.screenshot({ path: 'tools/shots/95_minimap_fixed.png' });
await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== MINIMAP RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
