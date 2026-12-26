import * as THREE from 'three';
import { mulberry32 } from './utils.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finishTexture(canvas, { repeat = [1, 1], srgb = true, aniso = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function addNoise(ctx, w, h, rng, amount = 18, alpha = 0.16) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * 2 * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.globalAlpha = 1;
}

function grunge(ctx, w, h, rng, count = 26, color = 'rgba(20,18,16,0.15)') {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 20 + rng() * 100;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

export function makeGroundTexture(aniso = 8) {
  const S = 1024;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(1337);
  ctx.fillStyle = '#57534c';
  ctx.fillRect(0, 0, S, S);

  // 大块色斑（水泥/沥青修补）
  for (let i = 0; i < 34; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 80 + rng() * 260;
    const h = 60 + rng() * 200;
    const shade = 62 + Math.floor(rng() * 38);
    ctx.fillStyle = `rgba(${shade + 8},${shade + 3},${shade - 6},0.28)`;
    ctx.fillRect(x, y, w, h);
  }
  // 细碎裂纹
  ctx.strokeStyle = 'rgba(20,18,16,0.42)';
  for (let i = 0; i < 20; i++) {
    let x = rng() * S;
    let y = rng() * S;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) {
      x += (rng() - 0.5) * 70;
      y += (rng() - 0.5) * 70;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // 伸缩缝
  ctx.strokeStyle = 'rgba(24,22,20,0.36)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 512, 0);
    ctx.lineTo(i * 512, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * 512);
    ctx.lineTo(S, i * 512);
    ctx.stroke();
  }
  // 沙尘
  grunge(ctx, S, S, rng, 32, 'rgba(190,150,105,0.13)');
  grunge(ctx, S, S, rng, 22, 'rgba(16,14,12,0.2)');
  // 地面标线（黄/白旧漆）
  ctx.save();
  ctx.translate(512, 512);
  ctx.strokeStyle = 'rgba(225,190,90,0.42)';
  ctx.lineWidth = 9;
  ctx.setLineDash([46, 32]);
  ctx.strokeRect(-238, -238, 476, 476);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(235,230,220,0.2)';
  ctx.lineWidth = 4;
  ctx.strokeRect(-210, -210, 420, 420);
  ctx.restore();

  // 小石子与油渍
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = `rgba(${180 + rng() * 50},${170 + rng() * 40},${150 + rng() * 30},${0.08 + rng() * 0.18})`;
    ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 2, 1 + rng() * 2);
  }
  addNoise(ctx, S, S, rng, 20);
  return finishTexture(c, { repeat: [11, 11], aniso });
}

export function makeConcreteTexture({ base = [126, 122, 114], seed = 7, seams = true, aniso = 4 } = {}) {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  ctx.fillRect(0, 0, S, S);

  // 浇筑层色差
  for (let i = 0; i < 22; i++) {
    const y = rng() * S;
    const h = 20 + rng() * 90;
    ctx.fillStyle = `rgba(${rng() > 0.5 ? 255 : 0},${rng() > 0.5 ? 250 : 0},${rng() > 0.5 ? 240 : 0},${0.02 + rng() * 0.035})`;
    ctx.fillRect(0, y, S, h);
  }
  // 雨痕与污渍
  for (let i = 0; i < 16; i++) {
    const x = rng() * S;
    const w = 2 + rng() * 8;
    const len = 80 + rng() * 240;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(20,18,16,0.24)');
    g.addColorStop(1, 'rgba(20,18,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, len);
  }
  grunge(ctx, S, S, rng, 18, 'rgba(20,18,16,0.16)');
  grunge(ctx, S, S, rng, 8, 'rgba(180,160,130,0.12)');
  // 螺栓孔
  for (let x = 64; x < S; x += 128) {
    for (let y = 64; y < S; y += 128) {
      ctx.fillStyle = 'rgba(24,22,20,0.5)';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(200,195,185,0.18)';
      ctx.beginPath();
      ctx.arc(x - 1, y - 1, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (seams) {
    ctx.strokeStyle = 'rgba(22,20,18,0.42)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(S, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, S);
    ctx.stroke();
  }
  addNoise(ctx, S, S, rng, 14);
  return finishTexture(c, { aniso });
}

export function makeContainerTexture(baseHex, code, seed = 1, aniso = 4) {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);

  // 竖向波纹
  for (let x = 0; x < S; x += 20) {
    const g = ctx.createLinearGradient(x, 0, x + 20, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.34)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.03)');
    g.addColorStop(0.86, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 18, 20, S - 36);
  }
  // 顶部/底部横梁
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(0, 0, S, 18);
  ctx.fillRect(0, S - 22, S, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(0, 18, S, 3);
  // 角柱
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(0, 0, 16, S);
  ctx.fillRect(S - 16, 0, 16, S);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(16, 0, 3, S);

  // 锈蚀与污渍
  for (let i = 0; i < 12; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 10 + rng() * 40;
    const h = 40 + rng() * 140;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(96,48,22,0.32)');
    g.addColorStop(1, 'rgba(96,48,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  grunge(ctx, S, S, rng, 16, 'rgba(15,12,10,0.25)');
  grunge(ctx, S, S, rng, 8, 'rgba(230,215,190,0.08)');

  // 编号与标识
  ctx.save();
  ctx.font = 'bold 46px "Arial Narrow", Arial, sans-serif';
  ctx.fillStyle = 'rgba(240,235,225,0.78)';
  ctx.textAlign = 'right';
  ctx.fillText(code, S - 34, 96);
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillStyle = 'rgba(240,235,225,0.55)';
  ctx.fillText('BLACKHAVEN LOGISTICS', S - 34, 124);
  ctx.restore();

  // 黄色警示块
  ctx.fillStyle = 'rgba(240,190,50,0.62)';
  ctx.fillRect(38, S - 74, 96, 28);
  ctx.fillStyle = 'rgba(20,20,20,0.8)';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText('MAX 30T', 44, S - 54);

  // 铆钉
  ctx.fillStyle = 'rgba(15,15,15,0.6)';
  for (let y = 30; y < S - 20; y += 62) {
    ctx.beginPath();
    ctx.arc(8, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(S - 8, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  addNoise(ctx, S, S, rng, 12);
  return finishTexture(c, { aniso });
}

export function makeCrateTexture(seed = 3, aniso = 4) {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(seed);
  ctx.fillStyle = '#8d6a3d';
  ctx.fillRect(0, 0, S, S);
  // 木板
  for (let i = 0; i < 5; i++) {
    const y = i * 51.2;
    const tone = 110 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgb(${tone + 30},${tone},${tone - 46})`;
    ctx.fillRect(0, y + 2, S, 47);
    ctx.strokeStyle = 'rgba(30,20,10,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
    // 木纹
    ctx.strokeStyle = 'rgba(50,32,16,0.22)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      const yy = y + 8 + rng() * 36;
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(70, yy + (rng() - 0.5) * 8, 160, yy + (rng() - 0.5) * 8, S, yy);
      ctx.stroke();
    }
  }
  // 金属包角
  ctx.fillStyle = '#3a3b3c';
  ctx.fillRect(0, 0, 26, S);
  ctx.fillRect(S - 26, 0, 26, S);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(26, 0, 3, S);
  ctx.fillRect(S - 29, 0, 3, S);
  // 铆钉
  ctx.fillStyle = '#1f2021';
  for (let y = 18; y < S; y += 36) {
    ctx.beginPath();
    ctx.arc(13, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(S - 13, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // 模板喷字
  ctx.save();
  ctx.translate(S / 2, S / 2 + 6);
  ctx.rotate(-0.04);
  ctx.font = 'bold 46px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(25,22,18,0.68)';
  ctx.fillText('BH-07', 0, 0);
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText('SUPPLY // 5.56', 0, 30);
  ctx.restore();
  grunge(ctx, S, S, rng, 8, 'rgba(20,14,10,0.25)');
  addNoise(ctx, S, S, rng, 14);
  return finishTexture(c, { aniso });
}

export function makeMetalCrateTexture(seed = 9, aniso = 4) {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(seed);
  ctx.fillStyle = '#4c5a52';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(15,20,18,0.6)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, S - 8, S - 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, S - 28, S - 28);
  // 加强筋
  ctx.strokeStyle = 'rgba(18,24,22,0.55)';
  ctx.lineWidth = 5;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(14, i * 64);
    ctx.lineTo(S - 14, i * 64);
    ctx.stroke();
  }
  // 锁扣
  ctx.fillStyle = '#b7bcc0';
  ctx.fillRect(28, 98, 18, 28);
  ctx.fillRect(S - 46, 98, 18, 28);
  ctx.fillStyle = '#2a2d2e';
  ctx.fillRect(34, 106, 6, 12);
  ctx.fillRect(S - 40, 106, 6, 12);
  // 喷字
  ctx.save();
  ctx.font = 'bold 30px "Arial Black", Arial, sans-serif';
  ctx.fillStyle = 'rgba(235,220,170,0.68)';
  ctx.textAlign = 'center';
  ctx.fillText('AMMO', S / 2, 52);
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText('7.62 // 240 RDS', S / 2, 190);
  ctx.restore();
  grunge(ctx, S, S, rng, 8, 'rgba(15,18,16,0.28)');
  addNoise(ctx, S, S, rng, 14);
  return finishTexture(c, { aniso });
}

export function makeHazardTexture(aniso = 4) {
  const W = 256;
  const H = 64;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e3b23a';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1b1b1c';
  for (let x = -H; x < W + H; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + 22, H);
    ctx.lineTo(x + 22 + H, 0);
    ctx.lineTo(x + H, 0);
    ctx.closePath();
    ctx.fill();
  }
  const rng = mulberry32(88);
  grunge(ctx, W, H, rng, 6, 'rgba(20,15,10,0.25)');
  return finishTexture(c, { aniso });
}

export function makeBarrelTexture(aniso = 4) {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(21);
  ctx.fillStyle = '#8f3a28';
  ctx.fillRect(0, 0, S, S);
  // 竖条高光
  for (let x = 0; x < S; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, S);
  }
  // 箍带
  ctx.fillStyle = 'rgba(25,18,14,0.6)';
  ctx.fillRect(0, 22, S, 7);
  ctx.fillRect(0, 96, S, 7);
  ctx.fillStyle = 'rgba(240,210,90,0.8)';
  ctx.fillRect(34, 48, 60, 28);
  ctx.fillStyle = '#1c1c1c';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FLAM', S / 2, 67);
  grunge(ctx, S, S, rng, 6, 'rgba(20,12,8,0.3)');
  addNoise(ctx, S, S, rng, 12);
  return finishTexture(c, { aniso });
}

export function makeDecalTexture() {
  const S = 64;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 26);
  g.addColorStop(0, 'rgba(8,8,8,0.95)');
  g.addColorStop(0.35, 'rgba(20,18,16,0.82)');
  g.addColorStop(0.62, 'rgba(50,44,38,0.38)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,10,0.6)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(32 + Math.cos(a) * 6, 32 + Math.sin(a) * 6);
    ctx.lineTo(32 + Math.cos(a) * (14 + (i % 3) * 5), 32 + Math.sin(a) * (14 + (i % 3) * 5));
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeMuzzleTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.translate(S / 2, S / 2);
  // 中心光晕
  let g = ctx.createRadialGradient(0, 0, 0, 0, 0, 54);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.25, 'rgba(255,205,110,0.95)');
  g.addColorStop(0.55, 'rgba(255,130,40,0.45)');
  g.addColorStop(1, 'rgba(255,90,10,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fill();
  // 星芒
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i / 6) * Math.PI * 2 + 0.22);
    const len = i % 2 === 0 ? 60 : 38;
    const gg = ctx.createLinearGradient(0, 0, len, 0);
    gg.addColorStop(0, 'rgba(255,245,210,0.95)');
    gg.addColorStop(0.5, 'rgba(255,170,60,0.55)');
    gg.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeGlowTexture(color = '255,255,255') {
  const S = 64;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${color},1)`);
  g.addColorStop(0.35, `rgba(${color},0.7)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeSignTexture(title, subtitle = '', { bg = '#171a1f', fg = '#f4efe6', accent = '#ff9d3c', width = 512, height = 160, border = true } = {}) {
  const c = makeCanvas(width, height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  const rng = mulberry32(title.length * 17 + 3);
  grunge(ctx, width, height, rng, 8, 'rgba(0,0,0,0.25)');
  if (border) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = accent;
    ctx.fillRect(8, 8, 14, height - 16);
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fs = Math.floor(height * (subtitle ? 0.4 : 0.52));
  ctx.font = `900 ${fs}px "Arial Black", "Microsoft YaHei", sans-serif`;
  ctx.fillText(title, width / 2 + 6, height * (subtitle ? 0.42 : 0.52));
  if (subtitle) {
    ctx.font = `700 ${Math.floor(height * 0.17)}px Arial, "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = accent;
    ctx.fillText(subtitle, width / 2 + 6, height * 0.76);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeBannerTexture(title, sub, accent = '#ff9d3c') {
  return makeSignTexture(title, sub, { bg: '#12151a', fg: '#f1ece3', accent, width: 512, height: 192 });
}

export function makeRangeMarkerTexture(label) {
  const W = 256;
  const H = 128;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(15,17,20,0.72)';
  ctx.fillRect(10, 18, W - 20, H - 36);
  ctx.strokeStyle = '#ffb24a';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 18, W - 20, H - 36);
  ctx.fillStyle = '#ffe6c0';
  ctx.font = '900 68px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W / 2, H / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeBullseyeTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const cx = S / 2;
  const cy = S / 2;
  const colors = ['#d8d2c6', '#c8452f', '#d8d2c6', '#c8452f', '#ffb23c'];
  const radii = [120, 96, 72, 46, 20];
  for (let i = 0; i < radii.length; i++) {
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.arc(cx, cy, radii[i], 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,18,16,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeLabelTexture(text, color = '#ff9d3c', bg = 'rgba(12,14,18,0.82)') {
  const W = 256;
  const H = 72;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(4, 8, W - 8, H - 16, 10);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = '700 30px "Microsoft YaHei", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
