// 地图扩建回归测试：黑港 / 沙二 / 一打一 新建筑与障碍物、出生点有效性与全出生点连通性
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.BH_URL || 'http://127.0.0.1:8080/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; const warns = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(m.text().slice(0, 160));
  if (m.type() === 'warning' && /spawn blocked/i.test(m.text())) warns.push(m.text().slice(0, 160));
});
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', null, { timeout: 30000 });
await page.waitForTimeout(500);

const probe = (key) => page.evaluate((k) => {
  const w = window.__BH__.worlds[k];
  const valid = w.spawnPoints.filter((s, i) => w.spawnValid[i]);
  const tags = {};
  for (const c of w.colliders) tags[c.tag] = (tags[c.tag] || 0) + 1;
  const badPairs = [];
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      const p = w.findPath(valid[i].x, valid[i].z, valid[j].x, valid[j].z);
      if (!p.length) badPairs.push(`${valid[i].id}->${valid[j].id}`);
    }
  }
  const truck = w.colliders.find((c) => c.tag === 'truck');
  return {
    map: w.mapId, half: w.half, colliders: w.colliders.length, cover: w.coverPoints.length,
    spawns: w.spawnPoints.length, validSpawns: valid.length, badPairs, tags,
    truckWalkable: truck ? truck.walkable : false,
  };
}, key);

const port = await probe('port');
check('黑港地图：新增 3 辆可攀爬货运卡车 + 1 座可攀爬平顶岗哨', port.tags.truck === 3 && port.truckWalkable && port.tags.building >= 1, JSON.stringify({ truck: port.tags.truck, building: port.tags.building }));
check('黑港地图：新增检查站 / 泵房 / 大量掩体（碰撞体与掩体点显著增加）', port.colliders >= 235 && port.cover >= 560 && port.tags.crate >= 60 && port.tags.barrel >= 32, JSON.stringify({ colliders: port.colliders, cover: port.cover, crate: port.tags.crate, barrel: port.tags.barrel }));
check('黑港地图：14 个出生点全部有效 + 任意两个出生点之间均可寻路到达', port.validSpawns === 14 && port.spawns === 14 && port.badPairs.length === 0, JSON.stringify({ valid: port.validSpawns, bad: port.badPairs }));

const dust = await probe('dust');
check('沙二地图：新增 2 座可攀爬平顶小屋 + 补充木箱与油桶掩体', dust.tags.d2annex >= 5 && dust.tags.d2crate >= 54 && dust.tags.d2barrel >= 24, JSON.stringify({ annex: dust.tags.d2annex, crate: dust.tags.d2crate, barrel: dust.tags.d2barrel }));
check('沙二地图：碰撞体与掩体点增加且 10 个出生点全部有效、全出生点互通', dust.colliders >= 138 && dust.cover >= 190 && dust.validSpawns === 10 && dust.badPairs.length === 0, JSON.stringify({ colliders: dust.colliders, cover: dust.cover, valid: dust.validSpawns, bad: dust.badPairs }));

const duel = await probe('duel');
check('一打一竞技场：补充对称掩体（木箱/油桶增加）且保持 48m 小地图', duel.half === 24 && duel.tags.d2crate >= 17 && duel.tags.d2barrel >= 10 && duel.cover >= 45, JSON.stringify({ half: duel.half, crate: duel.tags.d2crate, barrel: duel.tags.d2barrel, cover: duel.cover }));
check('一打一竞技场：6 个出生点全部有效 + 全出生点互通', duel.validSpawns === 6 && duel.badPairs.length === 0, JSON.stringify({ valid: duel.validSpawns, bad: duel.badPairs }));

check('三张地图加载无出生点被阻挡警告', warns.length === 0, warns.slice(0, 2).join(' | '));
check('全程无控制台错误 / 页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));

await browser.close();
const passed = results.filter((r) => r.ok).length;
console.log(`\n===== MAPS RESULT ${passed}/${results.length} =====`);
if (passed !== results.length) process.exitCode = 1;
