import { chromium } from 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__BH__ && window.__BH__.state === 'menu', { timeout: 45000 });
await page.evaluate(() => window.__BH__.startMode('ffa'));
await page.waitForFunction(() => window.__BH__.state === 'playing' && window.__BH__.game.bots.length === 5, { timeout: 15000 });
await page.waitForTimeout(300);
const out = await page.evaluate(async () => {
  const b = window.__BH__, g = b.game;
  g.debugGod = true;
  g.bots.slice(1).forEach((x, i) => { x.pos.set(-65 + i * 12, 0, -72); x.spawnProtectUntil = g.matchElapsed + 300; });
  const bot = g.bots[0];
  const rows = [];
  const guns = ['rifle', 'm4a1', 'm4a4', 'ak47', 'smg', 'mac10', 'mp9', 'pistol', 'usp', 'deagle', 'awp', 'g3sg1', 'ssg08'];
  for (const id of guns) {
    g.vm.equip(id, { instant: true });
    g.weaponId = id;
    g._giveAmmo(id);
    const w = g.currentWeapon;
    const res = {};
    for (const zone of ['chest', 'head']) {
      bot.pos.set(0, 0, 52); bot.yaw = 0; bot.alive = true; bot.hp = 100; bot.spawnProtectUntil = 0; bot.deathT = 0; bot.respawnAt = 0;
      g.player.pos.set(0, 0, 60); g.player.feetY = 0; g.player.yaw = 0; g.player.pitch = Math.atan2((zone === 'head' ? 1.66 : 1.31) - 1.72, 8);
      g.recoilPitch = 0; g.recoilYaw = 0; g.fireCooldown = 0; g.bloom = 0; g.vm.adsT = 1;
      const before = g.ammo[id].mag;
      g.tryFireGun();
      res[zone] = { hp: bot.hp, alive: bot.alive, dmg: 100 - bot.hp, mag: before - g.ammo[id].mag, killed: !bot.alive };
    }
    rows.push({ id, dmg: w.damage, headMult: w.headMult, chest: res.chest, head: res.head });
  }
  return rows;
});
let ok = true;
for (const r of out) {
  const expChest = r.dmg;
  const expHead = Math.round(r.dmg * r.headMult);
  const chestOk = r.chest.mag === 1 && (expChest >= 100 ? r.chest.killed : r.chest.dmg === expChest);
  const headOk = r.head.mag === 1 && (expHead >= 100 ? r.head.killed : r.head.dmg === expHead);
  if (!chestOk || !headOk) ok = false;
  console.log(`${chestOk && headOk ? 'PASS' : 'FAIL'}  ${r.id}: 躯干 ${r.chest.dmg}${r.chest.killed ? ' 击倒' : ''} (期望 ${expChest}) | 爆头 ${r.head.dmg}${r.head.killed ? ' 击倒' : ''} (期望 ${expHead})`);
}
console.log('ERRORS', errs.join(' | ') || '(none)');
console.log(ok && !errs.length ? 'COMBAT PASS' : 'COMBAT FAIL');
await browser.close();
process.exit(ok && !errs.length ? 0 : 1);
