import * as THREE from 'three';
import {
  WEAPONS, WEAPON_BY_ID, WEAPON_ORDER, WEAPONS_BY_CATEGORY, WEAPONS_BY_SLOT, LOADOUT_SLOTS, LOADOUT_SLOT_ORDER, DEFAULT_LOADOUT,
  THROWABLES, THROWABLE_ORDER, ARMOR_ITEMS, WEAPON_PRICES, ATTACK_ECONOMY, ATTACK_CONFIG,
  MODES, BOT_ROSTER, ZONES, TRAINING_TARGETS, TRAINING_SPAWN, ARENA_HALF,
} from './config.js';
import {
  clamp, lerp, damp, smoothstep, easeOutCubic, randRange, randInt, formatTime, formatKey, TAU, raySphere,
} from './utils.js';
import { Bot, HITBOX_DEFS } from './bots.js';
import { TrainingTarget } from './targets.js';

const BASE_FOV = 78;
const EYE_STAND = 1.72;
const EYE_CROUCH = 1.12;
const SLOT_ORDER = LOADOUT_SLOT_ORDER;
const TEAM_MODES = new Set(['team', 'attack']);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class Game {
  constructor({ renderer, camera, world, vm, effects, audio, ui, input, settings, callbacks = {} }) {
    this.renderer = renderer;
    this.camera = camera;
    this.world = world;
    this.scene = world.scene;
    this.vm = vm;
    this.effects = effects;
    this.audio = audio;
    this.ui = ui;
    this.input = input;
    this.settings = settings;
    this.callbacks = callbacks;

    this.state = 'menu';
    this.modeId = 'ffa';
    this.mode = MODES.ffa;
    this.matchElapsed = 0;
    this.timeLeft = 0;
    this.worldTime = 0;
    this.menuTime = 0;
    this.fps = 60;
    this.currentQualityLabel = '高清';

    this.bots = [];
    this.targets = [];
    this.teamScores = { alpha: 0, bravo: 0 };
    this.scoreboardOpen = false;
    this.mobileScoreOpen = false;

    this.player = this._makePlayer();
    this.playerEntity = this._makePlayerEntity();
    this.ammo = {};
    this.loadout = this._sanitizeLoadout(settings.loadout);
    this.weaponId = this.loadout.primary;
    this.prevWeaponId = this.loadout.secondary;
    this.lastGunId = this.loadout.primary;
    this.scoped = false;
    // 投掷物 / 商店 / 经济
    this.throwables = { he: 0, flash: 0, smoke: 0 };
    this.nadeIdx = 0;
    this.money = 0;
    this.moneyFree = true;
    this.shopWindowUntil = 0;
    this.projectiles = [];
    this.smokes = [];
    this.flashUntil = 0;
    this.flashStrength = 0;
    this.attack = null;
    this.planting = null;
    this.defusing = null;
    this.bombMesh = null;
    this.bombLight = null;
    this.climbK = 0;
    this.climbPhase = 0;
    this.fireCooldown = 0;
    this.autoReloadAt = 0;
    this.bloom = 0;
    this.lastShotTime = -10;
    this.lastKillTime = -10;
    this.multiKill = 0;
    this.sprinting = false;
    this.speedNorm = 0;
    this.moveInputX = 0;
    this.moveInputZ = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.camPunch = 0;
    this.fovCurrent = BASE_FOV;
    this.shake = { amp: 0, time: 0, dur: 0.001, seed: 0 };
    this.headPunch = 0;
    this.lastStepDist = 0;
    this.deathRoll = 0.7;

    this.training = {
      score: 0, shots: 0, hits: 0, headshots: 0, combo: 0, comboTimer: 0, maxCombo: 0, lastHitTime: -99, elapsed: 0,
    };

    // 供 UI 调用的视图模型回调
    this.vm.callbacks.onSwitched = (id) => this._onWeaponSwitched(id);
    this.vm.callbacks.onReloadComplete = (id) => this._onReloadComplete(id);
    this.vm.callbacks.onInspectChange = (visible, weapon) => this.ui.setInspectTag(visible, weapon);

    this.targetGroup = new THREE.Group();
    this.scene.add(this.targetGroup);
  }

  _makePlayer() {
    return {
      pos: new THREE.Vector3(20, 0, 26), feetY: 0, vy: 0, grounded: true,
      yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: false, crouchT: 0,
      hp: 100, maxHp: 100, alive: true, respawnAt: 0, spawnProtectUntil: 0, lastDamageTime: -99,
      bobPhase: 0, stepAcc: 0, landDip: 0, landVel: 0, deathAt: 0,
      shots: 0, hits: 0, damageDealt: 0, kills: 0, deaths: 0, headshots: 0, bestStreak: 0,
      armor: 0, helmet: false,
      slideT: 0, slideDur: 0.78, slideDirX: 0, slideDirZ: 0, slideSpeed: 8.2, slideK: 0, slideCd: 0,
      climbing: null,
    };
  }

  _makePlayerEntity() {
    return {
      isPlayer: true, team: 'ffa', name: '你', color: '#ff9d3c', pos: this.player.pos,
      alive: true, hp: 100, maxHp: 100, spawnProtectUntil: 0,
      kills: 0, deaths: 0, headshots: 0, streak: 0, shots: 0, hits: 0, damageDealt: 0, bestStreak: 0,
      getAimPoint: (out = new THREE.Vector3()) => {
        const c = Math.max(smoothstep(this.player.crouchT), clamp(this.player.slideK || 0, 0, 1));
        return out.set(this.player.pos.x, this.player.feetY + lerp(1.25, 0.72, c), this.player.pos.z);
      },
      getEyePos: (out = new THREE.Vector3()) => {
        const c = Math.max(smoothstep(this.player.crouchT), clamp(this.player.slideK || 0, 0, 1));
        return out.set(this.player.pos.x, this.player.feetY + lerp(EYE_STAND, EYE_CROUCH, c), this.player.pos.z);
      },
    };
  }

  _sanitizeLoadout(lo) {
    const src = lo || {};
    const out = { ...DEFAULT_LOADOUT };
    for (const slot of LOADOUT_SLOT_ORDER) {
      const list = WEAPONS_BY_SLOT[slot] || [];
      if (src[slot] && list.some((w) => w.id === src[slot])) out[slot] = src[slot];
    }
    return out;
  }

  // 切换当前世界（黑港 / 沙二）
  setWorld(world) {
    if (!world) return;
    this.world = world;
    this.scene = world.scene;
  }

  // ================= 对局生命周期 =================
  enterMenu() {
    this.state = 'menu';
    this._cleanupMatch();
    this.input.setEnabled(false);
    this.ui.showMenu();
    this.menuTime = 0;
    this.camera.fov = 54;
    this.camera.updateProjectionMatrix();
  }

  _cleanupMatch() {
    for (const b of this.bots) b.dispose();
    this.bots = [];
    for (const t of this.targets) t.dispose();
    this.targets = [];
    this._clearProjectiles();
    this._removeBombMesh();
    this.effects.clear();
    this.vm.cancelInspect();
    this.vm.cancelReload();
    this.scoped = false;
    this.attack = null;
    this.planting = null;
    this.defusing = null;
    this.flashUntil = 0;
    this.climbK = 0;
    const pl = this.player;
    if (pl) {
      pl.climbing = null; pl.slideT = 0; pl.slideK = 0; pl.slideCd = 0;
      pl.armor = 0; pl.helmet = false;
    }
    this.scoreboardOpen = false;
    this.mobileScoreOpen = false;
    this.ui.setScoreboardOpen(false, this);
    this.ui.hideRespawn();
    this.ui.clearTransient();
    this.input.clear();
    this.ui.scoreSig = '';
    this.ui.lastHud = {};
  }

  startMatch(modeId) {
    const mode = MODES[modeId] || MODES.ffa;
    this._cleanupMatch();
    this.ui.closeAllModals();
    this.modeId = mode.id;
    this.mode = mode;
    this.matchElapsed = 0;
    this.timeLeft = mode.duration;
    this.teamScores = { alpha: 0, bravo: 0 };
    this.lastKillTime = -10;
    this.multiKill = 0;
    this.fireCooldown = 0;
    this.autoReloadAt = 0;
    this.bloom = 0;
    this.lastShotTime = -10;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.camPunch = 0;
    this.shake = { amp: 0, time: 0, dur: 0.001, seed: 0 };
    this.training = { score: 0, shots: 0, hits: 0, headshots: 0, combo: 0, comboTimer: 0, maxCombo: 0, lastHitTime: -99, elapsed: 0 };
    this.duelTarget = 0;
    this.fovCurrent = BASE_FOV;

    // 重置玩家与战绩
    const teamMode = TEAM_MODES.has(mode.id);
    const pe = this.playerEntity;
    pe.team = teamMode ? 'alpha' : 'ffa';
    pe.alive = true;
    pe.hp = 100;
    pe.kills = 0;
    pe.deaths = 0;
    pe.headshots = 0;
    pe.streak = 0;
    pe.bestStreak = 0;
    pe.shots = 0;
    pe.hits = 0;
    pe.damageDealt = 0;
    pe.spawnProtectUntil = 0;
    const p = this.player;
    p.alive = true;
    p.hp = 100;
    p.kills = 0;
    p.deaths = 0;
    p.headshots = 0;
    p.bestStreak = 0;
    p.shots = 0;
    p.hits = 0;
    p.damageDealt = 0;
    p.crouch = false;
    p.crouchT = 0;
    p.vy = 0;
    p.grounded = true;
    p.vx = 0;
    p.vz = 0;
    p.pitch = 0;
    p.landDip = 0;
    p.landVel = 0;
    p.lastDamageTime = -99;
    p.armor = 0;
    p.helmet = false;
    p.slideT = 0; p.slideK = 0; p.slideCd = 0;
    p.climbing = null;

    // 携带装备：1 主武器 + 1 副武器 + 1 近战
    this.loadout = this._sanitizeLoadout(this.settings.loadout);
    this.scoped = false;
    this.weaponId = this.loadout.primary;
    this.prevWeaponId = this.loadout.secondary;
    this.lastGunId = this.loadout.primary;
    this._resetAmmo();
    this.vm.equip(this.weaponId, { instant: true });

    // 经济与投掷物：攻防模式需金钱购买，其余模式免费补给
    this.moneyFree = mode.id !== 'attack';
    this.money = this.moneyFree ? 0 : ATTACK_ECONOMY.startMoney;
    this.throwables = this.moneyFree ? { he: 1, flash: 1, smoke: 1 } : { he: 0, flash: 0, smoke: 0 };
    this.nadeIdx = 0;
    this.shopWindowUntil = this.matchElapsed + 10;

    if (mode.id === 'training') {
      this._setupTraining();
    } else if (mode.id === 'attack') {
      this._setupAttackMatch();
    } else if (mode.id === 'duel') {
      this._setupDuelMatch();
    } else if (mode.id === 'team') {
      this._setupTeamMatch();
    } else {
      this._setupFfaMatch();
    }

    this.state = 'playing';
    this.ui.showHUD();
    this.ui.setInspectTag(false);
    this.ui.hideRespawn();
    this.input.setEnabled(true);
    this.input.clear();
    this._updateCamera(0.016, true);
    this.audio.playSpawn();
    if (mode.id === 'training') {
      this.ui.showKillToast('自由训练', '靶场已开放 · 无限备弹 · 随时检视武器', 'streak');
    } else if (mode.id === 'attack') {
      // 攻防模式由 _startAttackRound 负责开场提示
    } else if (mode.id === 'duel') {
      this.ui.showKillToast('行动开始', `一打一 · 先取 ${this.duelTarget || 8} 杀获胜`, '');
    } else {
      this.ui.showKillToast('行动开始', mode.id === 'team' ? 'ALPHA vs BRAVO · 5 分钟对抗' : '大乱斗 · 5 分钟内击杀最多者胜', '');
    }
  }

  _resetAmmo() {
    this.ammo = {};
    for (const slot of LOADOUT_SLOT_ORDER) {
      const id = this.loadout[slot];
      const w = WEAPON_BY_ID[id];
      if (!w) continue;
      if (w.fireMode === 'melee') this.ammo[id] = { mag: 0, reserve: 0 };
      else this.ammo[id] = { mag: w.mag, reserve: w.reserve };
    }
  }

  _giveAmmo(id) {
    const w = WEAPON_BY_ID[id];
    if (!w) return;
    if (w.fireMode === 'melee') this.ammo[id] = { mag: 0, reserve: 0 };
    else this.ammo[id] = { mag: w.mag, reserve: w.reserve };
  }

  _validSpawns() {
    return this.world.spawnPoints.filter((s, i) => this.world.spawnValid[i]);
  }

  _facingCenter(x, z) {
    return { botYaw: Math.atan2(-x, -z), playerYaw: Math.atan2(x, z) };
  }

  _pickSpreadSpawns(candidates, count) {
    const pool = [...candidates];
    const chosen = [];
    if (!pool.length) return chosen;
    // 第一个随机
    chosen.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    while (chosen.length < count && pool.length) {
      let bestI = 0;
      let bestScore = -1;
      for (let i = 0; i < pool.length; i++) {
        let minD = 1e9;
        for (const c of chosen) minD = Math.min(minD, Math.hypot(pool[i].x - c.x, pool[i].z - c.z));
        const score = minD + Math.random() * 8;
        if (score > bestScore) {
          bestScore = score;
          bestI = i;
        }
      }
      chosen.push(pool.splice(bestI, 1)[0]);
    }
    return chosen;
  }

  _setupFfaMatch() {
    const valid = this._validSpawns();
    const spawns = this._pickSpreadSpawns(valid, 6);
    const profiles = BOT_ROSTER.slice(0, 5);
    for (let i = 0; i < profiles.length; i++) {
      const sp = spawns[i + 1] || spawns[0];
      const f = this._facingCenter(sp.x, sp.z);
      const bot = new Bot({
        id: `bot_${i}`, profile: profiles[i], team: 'ffa', game: this, scene: this.scene,
        x: sp.x, z: sp.z, yaw: f.botYaw, teamLabel: 'FREE',
      });
      bot.spawnProtectUntil = 1.1;
      this.bots.push(bot);
    }
    const psp = spawns[0] || valid[0] || { x: 0, z: 60 };
    this._spawnPlayer(psp, 2.4, true);
  }

  // 一打一模式：玩家 vs 1 名精英 AI 佣兵，先取 8 杀或 5 分钟击杀领先者胜
  _setupDuelMatch() {
    const valid = this._validSpawns();
    const alpha = valid.filter((s) => s.side === 'alpha');
    const bravo = valid.filter((s) => s.side === 'bravo');
    let psp, sp;
    if (alpha.length && bravo.length) {
      // 竞技场南北对称出生点：随机挑一组对称位，玩家南侧、对手北侧
      const i = Math.floor(Math.random() * Math.min(alpha.length, bravo.length));
      psp = alpha[i];
      sp = bravo[i] || bravo[0];
    } else {
      const spawns = this._pickSpreadSpawns(valid, 2);
      psp = spawns[0] || valid[0] || { x: 0, z: 60 };
      sp = spawns[1] || spawns[0] || psp;
    }
    const profile = { ...BOT_ROSTER[0] };
    const f = this._facingCenter(sp.x, sp.z);
    const bot = new Bot({
      id: 'bot_duel', profile, team: 'ffa', game: this, scene: this.scene,
      x: sp.x, z: sp.z, yaw: f.botYaw, teamLabel: 'DUEL',
    });
    bot.spawnProtectUntil = 1.1;
    this.bots.push(bot);
    this.duelTarget = MODES.duel.killTarget || 8;
    this._spawnPlayer(psp, 2.4, true);
  }

  // 一打一复活点：按南北半场选择，并尽量远离存活对手
  _chooseDuelSpawn(side) {
    const valid = this._validSpawns();
    let candidates = valid.filter((s) => s.side === side);
    if (!candidates.length) candidates = valid;
    const enemies = [];
    if (this.playerEntity.alive) enemies.push({ x: this.player.pos.x, z: this.player.pos.z });
    for (const b of this.bots) if (b.alive) enemies.push({ x: b.pos.x, z: b.pos.z });
    let best = candidates[0];
    let bestScore = -1e9;
    for (const sp of candidates) {
      let score = 100;
      for (const e of enemies) score = Math.min(score, Math.hypot(sp.x - e.x, sp.z - e.z));
      score += Math.random() * 4;
      if (score > bestScore) { bestScore = score; best = sp; }
    }
    return best;
  }

  _setupTeamMatch() {
    const valid = this._validSpawns();
    const alphaSpawns = this._pickSpreadSpawns(valid.filter((s) => s.side === 'alpha'), 3);
    const bravoSpawns = this._pickSpreadSpawns(valid.filter((s) => s.side === 'bravo'), 3);
    const allyProfiles = [BOT_ROSTER[2], BOT_ROSTER[3]];
    const enemyProfiles = [BOT_ROSTER[0], BOT_ROSTER[1], BOT_ROSTER[4]];
    let idx = 0;
    for (let i = 0; i < allyProfiles.length; i++) {
      const sp = alphaSpawns[i + 1] || alphaSpawns[0];
      const f = this._facingCenter(sp.x, sp.z);
      const bot = new Bot({
        id: `bot_${idx++}`, profile: allyProfiles[i], team: 'alpha', game: this, scene: this.scene,
        x: sp.x, z: sp.z, yaw: f.botYaw, teamLabel: 'ALPHA',
      });
      bot.spawnProtectUntil = 1.2;
      this.bots.push(bot);
    }
    for (let i = 0; i < enemyProfiles.length; i++) {
      const sp = bravoSpawns[i] || bravoSpawns[0];
      const f = this._facingCenter(sp.x, sp.z);
      const bot = new Bot({
        id: `bot_${idx++}`, profile: enemyProfiles[i], team: 'bravo', game: this, scene: this.scene,
        x: sp.x, z: sp.z, yaw: f.botYaw, teamLabel: 'BRAVO',
      });
      bot.spawnProtectUntil = 1.1;
      this.bots.push(bot);
    }
    const psp = alphaSpawns[0] || valid[0];
    this._spawnPlayer(psp, 2.4, true);
  }

  _setupTraining() {
    this.targets = TRAINING_TARGETS.map((def) => {
      const t = new TrainingTarget(this.scene, def);
      return t;
    });
    this._spawnPlayer({ x: TRAINING_SPAWN.x, z: TRAINING_SPAWN.z, forceYaw: TRAINING_SPAWN.yaw }, 1.2, true);
  }

  // ================= 攻防模式（爆破回合 / 沙二地图） =================
  _setupAttackMatch() {
    this.attack = {
      round: 0, wins: { alpha: 0, bravo: 0 }, winsNeeded: ATTACK_CONFIG.winsNeeded,
      roundState: 'buy', roundTime: ATTACK_CONFIG.buyTime, roundEndT: 0,
      bomb: { state: 'carried', x: 0, z: 0, timer: 0, defuseT: 0, defuser: null },
      site: 'A', plantT: 0, plantSite: null, lastBeep: 0,
    };
    this._startAttackRound(true);
  }

  _startAttackRound(first = false) {
    const a = this.attack;
    a.round++;
    a.roundState = 'buy';
    a.roundTime = ATTACK_CONFIG.buyTime;
    a.roundEndT = 0;
    a.site = (a.round % 2 === 1) ? 'A' : 'B';
    a.bomb = { state: 'carried', x: 0, z: 0, timer: 0, defuseT: 0, defuser: null };
    a.plantT = 0;
    a.plantSite = null;
    a.lastBeep = 0;
    this.planting = null;
    this.defusing = null;
    this._removeBombMesh();
    this._clearProjectiles();
    for (const b of this.bots) b.dispose();
    this.bots = [];
    const world = this.world;
    const alphaSpawns = world.spawnPoints.filter((s) => s.side === 'alpha');
    const bravoSpawns = world.spawnPoints.filter((s) => s.side === 'bravo');
    const allyProfiles = [BOT_ROSTER[2], BOT_ROSTER[3]];
    const enemyProfiles = [BOT_ROSTER[0], BOT_ROSTER[1], BOT_ROSTER[4]];
    let idx = 0;
    for (let i = 0; i < allyProfiles.length; i++) {
      const sp = alphaSpawns[i + 1] || alphaSpawns[0];
      const f = this._facingCenter(sp.x, sp.z);
      const bot = new Bot({
        id: `bot_${idx++}`, profile: allyProfiles[i], team: 'alpha', game: this, scene: this.scene,
        x: sp.x, z: sp.z, yaw: f.botYaw, teamLabel: 'ALPHA',
      });
      bot.spawnProtectUntil = 0;
      this.bots.push(bot);
    }
    const guards = ['A', 'A', 'B'];
    for (let i = 0; i < enemyProfiles.length; i++) {
      const sp = bravoSpawns[i] || bravoSpawns[0];
      const f = this._facingCenter(sp.x, sp.z);
      const bot = new Bot({
        id: `bot_${idx++}`, profile: enemyProfiles[i], team: 'bravo', game: this, scene: this.scene,
        x: sp.x, z: sp.z, yaw: f.botYaw, teamLabel: 'BRAVO',
      });
      bot.spawnProtectUntil = 0;
      bot.defGuard = guards[i] || 'A';
      this.bots.push(bot);
    }
    const psp = alphaSpawns[0] || world.spawnPoints[0];
    this._spawnPlayer(psp, ATTACK_CONFIG.buyTime + 1.6, true);
    this.shopWindowUntil = this.matchElapsed + ATTACK_CONFIG.buyTime + 2;
    this._updateAttackBots();
    this.ui.showKillToast(`第 ${a.round} 回合 · 进攻方`, `前往 ${a.site} 包点安放炸弹 · 按 B 打开商店`, 'streak');
    this.audio.playCountdown();
  }

  _updateAttackBots() {
    const a = this.attack;
    if (!a) return;
    const sites = this.world.bombsites || { A: { x: 38.5, z: -28 }, B: { x: -38.5, z: -28 } };
    const planted = a.bomb.state === 'planted';
    for (const b of this.bots) {
      if (b.team === 'alpha') {
        if (a.roundState === 'buy') { b.objectiveGoal = null; continue; }
        if (planted) b.objectiveGoal = { x: a.bomb.x + (b.seed > 0 ? 2.4 : -2.4), z: a.bomb.z + 1.6 };
        else {
          const s = sites[a.site] || sites.A;
          b.objectiveGoal = { x: s.x + (b.seed > 0 ? 2.8 : -2.8), z: s.z + (b.seed > 0 ? -2.2 : 2.2) };
        }
      } else {
        if (a.roundState === 'buy') { b.objectiveGoal = null; continue; }
        if (planted) b.objectiveGoal = { x: a.bomb.x + (b.seed > 0 ? 0.9 : -0.9), z: a.bomb.z + (b.seed > 0 ? 0.7 : -0.7) };
        else {
          const s = sites[b.defGuard || 'A'] || sites.A;
          b.objectiveGoal = { x: s.x + (b.seed > 0 ? 3.6 : -3.6), z: s.z + (b.seed > 0 ? 2.6 : -2.6) };
        }
      }
    }
  }

  _bombsiteAt(x, z) {
    const sites = this.world.bombsites;
    if (!sites) return null;
    for (const key of Object.keys(sites)) {
      const s = sites[key];
      if (Math.hypot(x - s.x, z - s.z) <= (s.r || ATTACK_CONFIG.siteRadius)) return s;
    }
    return null;
  }

  _spawnBombMesh(x, z) {
    this._removeBombMesh();
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a2c2a, roughness: 0.6, metalness: 0.3 }));
    body.position.y = 0.11;
    body.castShadow = true;
    g.add(body);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.22), new THREE.MeshStandardMaterial({ color: 0xc9a23a, roughness: 0.5, metalness: 0.2 }));
    pad.position.y = 0.24;
    g.add(pad);
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff2010, emissiveIntensity: 1.5, roughness: 0.3 });
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), lightMat);
    light.position.set(0, 0.3, 0);
    g.add(light);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.bombMesh = g;
    this.bombLight = light;
  }

  _removeBombMesh() {
    if (this.bombMesh) {
      this.scene.remove(this.bombMesh);
      this.bombMesh = null;
      this.bombLight = null;
    }
  }

  _detonateBomb(x, z) {
    const pos = new THREE.Vector3(x, 1.2, z);
    this.audio.playExplosion(this.camera.position.distanceTo(pos));
    this.addShake(0.14, 0.6);
    this.effects.spawnHitBurst(pos, 0xffb04a);
    this.effects.spawnSpark(pos, new THREE.Vector3(0, 1, 0), { count: 30, color: 0xffb060, speed: 10, size: 0.2, gravity: -8 });
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const d = Math.hypot(bot.pos.x - x, bot.pos.z - z);
      if (d < 16) bot.takeDamage(Math.max(20, 200 * (1 - d / 16)), this.playerEntity, 'chest', 'he', this);
    }
    if (this.player.alive) {
      const d = Math.hypot(this.player.pos.x - x, this.player.pos.z - z);
      if (d < 16) this._applyPlayerDamage(Math.max(15, 150 * (1 - d / 16)), null, 'chest', false);
    }
  }

  _updateAttack(dt) {
    const a = this.attack;
    if (!a) return;
    const cfg = ATTACK_CONFIG;
    const p = this.player;
    const now = this.matchElapsed;
    if (a.roundState === 'buy') {
      a.roundTime = Math.max(0, a.roundTime - dt);
      this.timeLeft = a.roundTime;
      if (a.roundTime <= 0) {
        a.roundState = 'live';
        a.roundTime = cfg.roundTime;
        this._updateAttackBots();
        this.ui.showKillToast('回合开始', `前往 ${a.site} 包点安放炸弹`, '');
        this.audio.playCountdown();
      }
      return;
    }
    if (a.roundState === 'ended') {
      a.roundEndT -= dt;
      this.timeLeft = Math.max(0, a.roundEndT);
      if (a.roundEndT <= 0) {
        if (a.wins.alpha >= a.winsNeeded || a.wins.bravo >= a.winsNeeded) this._endMatch();
        else this._startAttackRound();
      }
      return;
    }
    if (a.roundState === 'live') {
      a.roundTime = Math.max(0, a.roundTime - dt);
      this.timeLeft = a.roundTime;
      // 玩家安放炸弹：站在包点内按住安放键（移动会打断）
      const site = p.alive ? this._bombsiteAt(p.pos.x, p.pos.z) : null;
      const holding = p.alive && !p.climbing && p.slideT <= 0 && this.input.isActionDown('plantBomb');
      const moving = Math.hypot(p.vx, p.vz) > 2.4;
      if (site && holding && !moving) {
        if (!a.plantSite) { a.plantSite = site.id; a.plantT = 0; }
        if (a.plantSite === site.id) {
          a.plantT += dt;
          this.planting = { progress: clamp(a.plantT / cfg.plantTime, 0, 1), site: site.id, label: '正在安放炸弹' };
          if (Math.floor(a.plantT / 0.45) !== Math.floor((a.plantT - dt) / 0.45)) this.audio.playPlantTick();
          if (a.plantT >= cfg.plantTime) {
            a.bomb.state = 'planted';
            a.bomb.x = p.pos.x;
            a.bomb.z = p.pos.z;
            a.bomb.timer = cfg.bombTime;
            a.bomb.defuseT = 0;
            a.roundState = 'planted';
            a.plantT = 0;
            this.planting = null;
            this._spawnBombMesh(p.pos.x, p.pos.z);
            if (!this.moneyFree) this.money = Math.min(ATTACK_ECONOMY.maxMoney, this.money + ATTACK_ECONOMY.plantReward);
            this.ui.showKillToast('炸弹已安放', `守住 ${site.id} 包点 ${cfg.bombTime} 秒 · 阻止拆弹`, 'head');
            this.audio.playPlantTick();
            this._updateAttackBots();
          }
        }
      } else {
        a.plantT = 0;
        a.plantSite = null;
        this.planting = null;
      }
      const alphaAlive = (p.alive ? 1 : 0) + this.bots.filter((b) => b.team === 'alpha' && b.alive).length;
      const bravoAlive = this.bots.filter((b) => b.team === 'bravo' && b.alive).length;
      if (bravoAlive === 0) { this._endAttackRound('alpha', '防守方已被全部消灭'); return; }
      if (alphaAlive === 0) { this._endAttackRound('bravo', '进攻方全员阵亡'); return; }
      if (a.roundTime <= 0) { this._endAttackRound('bravo', '回合时间耗尽'); return; }
      return;
    }
    if (a.roundState === 'planted') {
      const b = a.bomb;
      b.timer = Math.max(0, b.timer - dt);
      this.timeLeft = b.timer;
      // 防守方 Bot 靠近炸弹即停下拆弹（原地不动，仍会射击）
      let defusing = null;
      for (const bot of this.bots) bot.holdPosition = false;
      for (const bot of this.bots) {
        if (!bot.alive || bot.team !== 'bravo') continue;
        if (Math.hypot(bot.pos.x - b.x, bot.pos.z - b.z) <= cfg.defuseRange) { defusing = bot; break; }
      }
      if (defusing) {
        defusing.holdPosition = true;
        defusing.objectiveGoal = { x: defusing.pos.x, z: defusing.pos.z };
        if (b.defuser !== defusing) { b.defuser = defusing; b.defuseT = 0; }
        b.defuseT += dt;
        this.defusing = { progress: clamp(b.defuseT / cfg.defuseTime, 0, 1), label: '防守方正在拆弹' };
        if (b.defuseT >= cfg.defuseTime) {
          this.defusing = null;
          this._removeBombMesh();
          this._endAttackRound('bravo', '炸弹已被拆除');
          return;
        }
      } else {
        b.defuser = null;
        b.defuseT = Math.max(0, b.defuseT - dt * 0.5);
        this.defusing = null;
      }
      const interval = b.timer < 10 ? 0.28 : b.timer < 20 ? 0.55 : 0.9;
      if (now - a.lastBeep > interval) {
        a.lastBeep = now;
        this.audio.playBombBeep(b.timer < 10);
      }
      if (this.bombLight) {
        this.bombLight.material.emissiveIntensity = (now - a.lastBeep < 0.14) ? 5.0 : 0.9;
      }
      if (b.timer <= 0) {
        this._detonateBomb(b.x, b.z);
        this._removeBombMesh();
        this._endAttackRound('alpha', '炸弹引爆 · 进攻方获胜');
      }
    }
  }

  _endAttackRound(winner, reason) {
    const a = this.attack;
    if (!a || a.roundState === 'ended') return;
    a.roundState = 'ended';
    a.roundEndT = ATTACK_CONFIG.roundEndTime;
    a.wins[winner]++;
    this.planting = null;
    this.defusing = null;
    for (const b of this.bots) b.holdPosition = false;
    if (!this.moneyFree) {
      if (winner === 'alpha') this.money = Math.min(ATTACK_ECONOMY.maxMoney, this.money + ATTACK_ECONOMY.roundWin);
      else this.money = Math.min(ATTACK_ECONOMY.maxMoney, this.money + ATTACK_ECONOMY.roundLoss);
    }
    const win = winner === 'alpha';
    this.ui.showKillToast(win ? '回合胜利' : '回合失败', `${reason} · 比分 ${a.wins.alpha} : ${a.wins.bravo}`, win ? 'head' : '');
    this.audio.playStinger(win);
  }

  // ================= 商店 / 经济 =================
  _shopAllowed() {
    if (this.state !== 'playing' || !this.player.alive) return false;
    if (this.modeId === 'training') return true;
    return this.matchElapsed <= this.shopWindowUntil;
  }

  openShop() {
    if (this.state === 'shop') return true;
    if (this.state !== 'playing') return false;
    if (!this._shopAllowed()) {
      this.ui.showKillToast('商店未开放', '商店仅在开局 / 复活后的 10 秒内可使用', '');
      this.audio.playDeny();
      return false;
    }
    this.state = 'shop';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.vm.cancelInspect();
    this.ui.showShop(this);
    this.audio.playUi();
    return true;
  }

  closeShop() {
    if (this.state !== 'shop') return false;
    this.ui.hideShop();
    this.state = 'playing';
    this.input.setEnabled(true);
    this.input.clear();
    this.callbacks.onShopClose?.();
    return true;
  }

  shopPrice(kind, id) {
    if (this.moneyFree) return 0;
    if (kind === 'throw') return THROWABLES[id]?.price || 0;
    if (kind === 'armor') return ARMOR_ITEMS[id]?.price || 0;
    return WEAPON_PRICES[id] || 0;
  }

  buyItem(kind, id) {
    if (this.state !== 'shop') return { ok: false, msg: '商店未打开' };
    const price = this.shopPrice(kind, id);
    const p = this.player;
    let msg = '';
    let ok = true;
    if (!this.moneyFree && this.money < price) return { ok: false, msg: '金钱不足' };
    if (kind === 'weapon') {
      const w = WEAPON_BY_ID[id];
      if (!w) return { ok: false, msg: '未知武器' };
      if (this.loadout[w.slot] === id) return { ok: false, msg: '已装备该武器' };
      const oldId = this.loadout[w.slot];
      if (oldId && oldId !== id) delete this.ammo[oldId];
      this.loadout[w.slot] = id;
      this._giveAmmo(id);
      // 立即切换到新购买的武器
      this.vm.equip(id, { instant: true });
      this.weaponId = id;
      this.lastGunId = id;
      this.autoReloadAt = 0;
      msg = `已购买 ${w.name}`;
    } else if (kind === 'throw') {
      const t = THROWABLES[id];
      if (!t) return { ok: false, msg: '未知投掷物' };
      if ((this.throwables[id] || 0) >= t.max) return { ok: false, msg: `${t.name}已达携带上限` };
      this.throwables[id] = (this.throwables[id] || 0) + 1;
      this.nadeIdx = THROWABLE_ORDER.indexOf(id);
      msg = `已购买 ${t.name} ×1`;
    } else if (kind === 'armor') {
      const ar = ARMOR_ITEMS[id];
      if (!ar) return { ok: false, msg: '未知护甲' };
      if (p.armor >= ar.armor && (p.helmet || !ar.helmet)) return { ok: false, msg: '已拥有该防护' };
      p.armor = ar.armor;
      p.helmet = !!ar.helmet;
      msg = `已购买 ${ar.name}`;
    } else {
      return { ok: false, msg: '未知商品' };
    }
    if (!this.moneyFree) this.money = Math.max(0, this.money - price);
    this.audio.playBuy();
    this.ui.refreshShop(this, msg);
    return { ok: true, msg };
  }

  // ================= 投掷物 =================
  currentNade() {
    for (let i = 0; i < THROWABLE_ORDER.length; i++) {
      const t = THROWABLE_ORDER[(this.nadeIdx + i) % THROWABLE_ORDER.length];
      if ((this.throwables[t] || 0) > 0) return t;
    }
    return null;
  }

  cycleNade() {
    const owned = THROWABLE_ORDER.filter((t) => (this.throwables[t] || 0) > 0);
    if (!owned.length) {
      this.ui.showKillToast('没有投掷物', '按 B 打开商店购买投掷物', '');
      this.audio.playDeny();
      return;
    }
    if (owned.length === 1) {
      this.nadeIdx = THROWABLE_ORDER.indexOf(owned[0]);
      return;
    }
    for (let i = 1; i <= THROWABLE_ORDER.length; i++) {
      const idx = (this.nadeIdx + i) % THROWABLE_ORDER.length;
      if ((this.throwables[THROWABLE_ORDER[idx]] || 0) > 0) {
        this.nadeIdx = idx;
        this.audio.playUi();
        return;
      }
    }
  }

  throwNade() {
    const p = this.player;
    if (this.state !== 'playing' || !p.alive || p.climbing) return false;
    if (this.vm.isSwitching) return false;
    const type = this.currentNade();
    if (!type) {
      this.ui.showKillToast('没有投掷物', '按 B 打开商店购买投掷物', '');
      this.audio.playDeny();
      return false;
    }
    this.throwables[type]--;
    this.vm.onThrow();
    this.audio.playThrow();
    const { forward, right, up } = this._viewBasis();
    const origin = this._viewOrigin().clone().addScaledVector(right, 0.2).addScaledVector(up, -0.08).addScaledVector(forward, 0.45);
    const vel = forward.clone().multiplyScalar(15.5).addScaledVector(up, 2.7).addScaledVector(right, 0.8);
    vel.x += p.vx * 0.35;
    vel.z += p.vz * 0.35;
    this._spawnProjectile(type, origin, vel, true);
    const next = this.currentNade();
    if (next) this.nadeIdx = THROWABLE_ORDER.indexOf(next);
    return true;
  }

  _spawnProjectile(type, pos, vel, fromPlayer) {
    const colors = { he: 0x2f4a2f, flash: 0xc2ccd4, smoke: 0x8a949c };
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: colors[type] || 0x555555, roughness: 0.5, metalness: 0.4 }),
    );
    mesh.position.copy(pos);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const fuse = type === 'he' ? 2.0 : type === 'flash' ? 1.5 : 1.2;
    this.projectiles.push({ type, mesh, pos: pos.clone(), vel: vel.clone(), fuse, fromPlayer, bounced: 0 });
  }

  _clearProjectiles() {
    for (const pr of this.projectiles) {
      this.scene.remove(pr.mesh);
      pr.mesh.geometry.dispose();
      pr.mesh.material.dispose();
    }
    this.projectiles = [];
    for (const s of this.smokes) {
      for (const sp of s.sprites) {
        this.scene.remove(sp);
        sp.material.dispose();
      }
    }
    this.smokes = [];
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.fuse -= dt;
      pr.vel.y -= 14 * dt;
      const nx = pr.pos.x + pr.vel.x * dt;
      const ny = pr.pos.y + pr.vel.y * dt;
      const nz = pr.pos.z + pr.vel.z * dt;
      const dx = nx - pr.pos.x;
      const dy = ny - pr.pos.y;
      const dz = nz - pr.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      let hit = null;
      if (dist > 1e-5) {
        hit = this.world.raycast(pr.pos.x, pr.pos.y, pr.pos.z, dx / dist, dy / dist, dz / dist, dist + 0.06, true);
      }
      if (hit) {
        const n = _v1.set(hit.nx, hit.ny, hit.nz);
        const vn = pr.vel.dot(n);
        pr.vel.addScaledVector(n, -1.6 * vn);
        pr.vel.multiplyScalar(0.55);
        pr.pos.x += n.x * 0.08;
        pr.pos.y += n.y * 0.08;
        pr.pos.z += n.z * 0.08;
        if (Math.abs(vn) > 2.2 && pr.bounced < 4) {
          pr.bounced++;
          if (pr.fromPlayer) this.audio.playBounce();
        }
      } else {
        pr.pos.set(nx, ny, nz);
      }
      if (pr.pos.y < 0.075) {
        pr.pos.y = 0.075;
        if (pr.vel.y < 0) {
          if (pr.vel.y < -2.2 && pr.bounced < 4 && pr.fromPlayer) { pr.bounced++; this.audio.playBounce(); }
          pr.vel.y = -pr.vel.y * 0.42;
        }
        pr.vel.x *= 0.72;
        pr.vel.z *= 0.72;
      }
      pr.mesh.position.copy(pr.pos);
      pr.mesh.rotation.x += dt * 6;
      if (pr.fuse <= 0) {
        this._detonate(pr);
        this.scene.remove(pr.mesh);
        pr.mesh.geometry.dispose();
        pr.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.t += dt;
      const grow = clamp(s.t / 0.6, 0, 1);
      const fade = clamp((s.life - s.t) / 1.5, 0, 1);
      for (const sp of s.sprites) {
        sp.scale.setScalar((sp.userData.base || 5) * (0.35 + 0.65 * grow));
        sp.material.opacity = 0.82 * fade * clamp(s.t / 0.4, 0, 1);
      }
      if (s.t >= s.life) {
        for (const sp of s.sprites) {
          this.scene.remove(sp);
          sp.material.dispose();
        }
        this.smokes.splice(i, 1);
      }
    }
  }

  _detonate(pr) {
    const now = this.matchElapsed;
    const teamMode = TEAM_MODES.has(this.modeId);
    if (pr.type === 'he') {
      const radius = 6.2;
      const camDist = pr.pos.distanceTo(this.camera.position);
      this.audio.playExplosion(camDist);
      this.effects.spawnHitBurst(pr.pos.clone(), 0xffb04a);
      this.effects.spawnSpark(pr.pos.clone(), new THREE.Vector3(0, 1, 0), { count: 18, color: 0xffb060, speed: 7.5, size: 0.16, gravity: -9 });
      this.effects.spawnSpark(pr.pos.clone(), new THREE.Vector3(0, 1, 0), { count: 10, color: 0x9a9a9a, speed: 3.2, size: 0.3, dust: true });
      this.addShake(clamp(0.12 * (1 - camDist / 26), 0, 0.1), 0.35);
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (teamMode && bot.team === this.playerEntity.team) continue;
        const d = Math.hypot(bot.pos.x - pr.pos.x, bot.pos.z - pr.pos.z);
        if (d > radius) continue;
        if (this.world.lineBlocked(pr.pos.x, pr.pos.y + 0.2, pr.pos.z, bot.pos.x, 1.2, bot.pos.z)) continue;
        const dmg = Math.max(8, 90 * (1 - d / radius));
        this._applyBotDamage(bot, dmg, 'chest', 'he', new THREE.Vector3(bot.pos.x, 1.2, bot.pos.z), new THREE.Vector3(0, 0, 0), {});
      }
      const p = this.player;
      if (p.alive) {
        const d = Math.hypot(p.pos.x - pr.pos.x, p.pos.z - pr.pos.z);
        if (d <= radius) {
          const eye = this._viewOrigin();
          if (!this.world.lineBlocked(pr.pos.x, pr.pos.y + 0.2, pr.pos.z, eye.x, eye.y, eye.z)) {
            const dmg = Math.max(6, 80 * (1 - d / radius)) * (pr.fromPlayer ? 0.75 : 1);
            if (dmg > 4) this._applyPlayerDamage(dmg, null, 'chest', false);
          }
        }
      }
    } else if (pr.type === 'flash') {
      const camDist = pr.pos.distanceTo(this.camera.position);
      this.audio.playFlashPop(camDist);
      this.effects.spawnSpark(pr.pos.clone(), new THREE.Vector3(0, 1, 0), { count: 10, color: 0xffffff, speed: 4.5, size: 0.14, gravity: -2 });
      const p = this.player;
      if (p.alive) {
        const eye = this._viewOrigin();
        const toNade = _v1.set(pr.pos.x - eye.x, pr.pos.y - eye.y, pr.pos.z - eye.z);
        const dist = toNade.length();
        if (dist < 26 && !this.world.lineBlocked(eye.x, eye.y, eye.z, pr.pos.x, pr.pos.y, pr.pos.z)) {
          const dir = this._viewBasis().forward;
          const dot = toNade.clone().normalize().dot(dir);
          if (dot > -0.25) {
            const strength = clamp(1.25 - dist / 26, 0.25, 1) * (dot > 0.2 ? 1 : 0.6);
            this.flashUntil = now + 1.2 + strength * 1.8;
            this.flashStrength = strength;
            this.ui.flashBlind(strength);
          }
        }
      }
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        const d = Math.hypot(bot.pos.x - pr.pos.x, bot.pos.z - pr.pos.z);
        if (d >= 20) continue;
        const eye = bot.getEyePos(new THREE.Vector3());
        if (this.world.lineBlocked(eye.x, eye.y, eye.z, pr.pos.x, pr.pos.y, pr.pos.z)) continue;
        const fx = Math.sin(bot.yaw);
        const fz = Math.cos(bot.yaw);
        const tx = pr.pos.x - eye.x;
        const tz = pr.pos.z - eye.z;
        const tl = Math.hypot(tx, tz) || 0.01;
        const dot = (tx * fx + tz * fz) / tl;
        if (dot > -0.2) {
          bot.blindUntil = Math.max(bot.blindUntil, now + 1.6 + (1 - d / 20) * 1.6);
          bot.reactionTimer = Math.max(bot.reactionTimer, 1.0);
        }
      }
    } else if (pr.type === 'smoke') {
      this.audio.playSmokeHiss();
      this._spawnSmoke(pr.pos);
    }
  }

  _makeSmokeTexture() {
    if (this._smokeTex) return this._smokeTex;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(214,218,222,0.95)');
    g.addColorStop(0.55, 'rgba(196,200,206,0.62)');
    g.addColorStop(1, 'rgba(180,184,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this._smokeTex = tex;
    return tex;
  }

  _spawnSmoke(pos) {
    const tex = this._makeSmokeTexture();
    const sprites = [];
    const n = 18;
    for (let i = 0; i < n; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, color: 0xb9c1c8 });
      const sp = new THREE.Sprite(mat);
      const ang = (i / n) * TAU + Math.random() * 0.6;
      const rad = i === 0 ? 0 : 1.0 + Math.random() * 2.6;
      sp.position.set(pos.x + Math.cos(ang) * rad, i === 0 ? 1.7 : 0.9 + Math.random() * 2.3, pos.z + Math.sin(ang) * rad);
      sp.userData.base = i === 0 ? 7.4 : 4.6 + Math.random() * 2.4;
      sp.scale.setScalar(0.5);
      this.scene.add(sp);
      sprites.push(sp);
    }
    this.smokes.push({ x: pos.x, y: pos.y, z: pos.z, r: 4.8, t: 0, life: 12, sprites });
  }

  // 烟幕遮挡视线判定（线段与烟团椭球求交）
  smokeBlocks(ax, ay, az, bx, by, bz) {
    for (const s of this.smokes) {
      if (s.t < 0.45 || s.t > s.life - 0.8) continue;
      const dx = bx - ax;
      const dy = (by - ay) * 0.62;
      const dz = bz - az;
      const fx = ax - s.x;
      const fy = (ay - 1.7) * 0.62;
      const fz = az - s.z;
      const A = dx * dx + dy * dy + dz * dz;
      if (A < 1e-6) continue;
      const B = 2 * (fx * dx + fy * dy + fz * dz);
      const C = fx * fx + fy * fy + fz * fz - s.r * s.r * 0.78;
      const disc = B * B - 4 * A * C;
      if (disc < 0) continue;
      const t = (-B - Math.sqrt(disc)) / (2 * A);
      if (t >= -0.05 && t <= 1.05) return true;
    }
    return false;
  }

  // ================= 滑铲 / 攀爬 =================
  _onCrouchPressed() {
    const p = this.player;
    if (!p.alive || p.climbing) return;
    if (p.slideT > 0) return;
    if (!p.crouch && p.grounded && this.sprinting && this.moveInputZ > 0.4 && p.slideCd <= 0 && !this.vm.isReloading) {
      this.startSlide();
    } else {
      p.crouch = !p.crouch;
    }
  }

  startSlide() {
    const p = this.player;
    if (p.slideT > 0 || !p.grounded || p.climbing) return false;
    const yaw = p.yaw;
    let dx = -Math.sin(yaw);
    let dz = -Math.cos(yaw);
    const mz = this.moveInputZ;
    const mx = this.moveInputX;
    if (Math.abs(mx) > 0.1 || mz < 0) {
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      dx = dx * mz + rx * mx;
      dz = dz * mz + rz * mx;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
    }
    p.slideDirX = dx;
    p.slideDirZ = dz;
    p.slideT = p.slideDur;
    p.slideCd = p.slideDur + 0.35;
    p.crouch = false;
    p.slideSpeed = Math.max(7.8, (this.currentWeapon.sprintSpeed || 7) + 1.3);
    this.audio.playSlide();
    return true;
  }

  _tryClimb() {
    const p = this.player;
    if (p.climbing || p.slideT > 0) return false;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const target = this.world.findClimbTarget(p.pos.x, p.pos.z, p.feetY, fx, fz, 0.42);
    if (!target) return false;
    if (Math.hypot(target.x - p.pos.x, target.z - p.pos.z) > 1.4) return false;
    const rise = target.y - p.feetY;
    p.climbing = {
      t: 0,
      dur: clamp(0.42 + rise * 0.1, 0.42, 0.82),
      fromX: p.pos.x, fromZ: p.pos.z, fromY: p.feetY,
      toX: target.x, toZ: target.z, toY: target.y,
    };
    p.vx = 0;
    p.vz = 0;
    p.vy = 0;
    p.grounded = false;
    p.crouch = false;
    p.slideT = 0;
    this.audio.playClimb();
    return true;
  }

  _spawnPlayer(sp, protection = 2.0, initial = false) {
    const p = this.player;
    const pe = this.playerEntity;
    p.pos.set(sp.x, 0, sp.z);
    p.feetY = 0;
    p.vy = 0;
    p.grounded = true;
    p.crouch = false;
    p.crouchT = 0;
    p.vx = 0;
    p.vz = 0;
    p.hp = 100;
    p.alive = true;
    p.lastDamageTime = -99;
    p.spawnProtectUntil = this.matchElapsed + protection;
    p.respawnAt = 0;
    if (sp.forceYaw !== undefined) p.yaw = sp.forceYaw;
    else {
      const f = this._facingCenter(sp.x, sp.z);
      p.yaw = f.playerYaw;
    }
    p.pitch = 0;
    p.landDip = 0;
    p.landVel = 0;
    p.stepAcc = 0;
    p.slideT = 0;
    p.slideK = 0;
    p.slideCd = 0;
    p.climbing = null;
    pe.alive = true;
    pe.hp = 100;
    pe.spawnProtectUntil = p.spawnProtectUntil;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.camPunch = 0;
    this.fovCurrent = BASE_FOV;
    this.scoped = false;
    this.climbK = 0;
    this.shake = { amp: 0, time: 0, dur: 0.001, seed: 0 };
    this.bloom = 0;
    this.autoReloadAt = 0;
    this.fireCooldown = 0.15;
    this._resetAmmo();
    let equipId = this.weaponId;
    if (!initial) {
      if (WEAPON_BY_ID[equipId]?.slot === 'melee') equipId = this.lastGunId || this.loadout.primary;
    }
    if (!WEAPON_BY_ID[equipId] || !this.ammo[equipId]) equipId = this.loadout.primary;
    this.weaponId = equipId;
    if (WEAPON_BY_ID[equipId]?.slot !== 'melee') this.lastGunId = equipId;
    this.vm.equip(equipId, { instant: true });
    // 复活后重新开放 10 秒商店窗口；非攻防模式免费补满投掷物
    this.shopWindowUntil = this.matchElapsed + 10;
    if (!initial && this.moneyFree) this.throwables = { he: 1, flash: 1, smoke: 1 };
    this.ui.hideRespawn();
    this.ui.setInspectTag(false);
  }

  _chooseSpawnFor(team, avoid = null) {
    const valid = this._validSpawns();
    let candidates = valid;
    if (TEAM_MODES.has(this.modeId)) candidates = valid.filter((s) => s.side === team);
    if (avoid) {
      const filtered = candidates.filter((s) => !avoid.has(s.id));
      if (filtered.length) candidates = filtered;
    }
    if (!candidates.length) candidates = valid;
    const enemies = [];
    const pe = this.playerEntity;
    if (pe.alive) enemies.push({ x: this.player.pos.x, z: this.player.pos.z, team: pe.team });
    for (const b of this.bots) {
      if (b.alive) enemies.push({ x: b.pos.x, z: b.pos.z, team: b.team });
    }
    let best = candidates[0];
    let bestScore = -1e9;
    for (const sp of candidates) {
      let score = 100;
      for (const e of enemies) {
        const d = Math.hypot(sp.x - e.x, sp.z - e.z);
        const weight = this.modeId === 'team' && e.team === team ? 0.35 : 1.0;
        score = Math.min(score, d * weight);
      }
      score += Math.random() * 6;
      if (score > bestScore) {
        bestScore = score;
        best = sp;
      }
    }
    return best;
  }

  // ================= 暂停 / 恢复 =================
  pause() {
    if (this.state !== 'playing') return false;
    this.state = 'paused';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.vm.cancelInspect();
    this.scoped = false;
    this.scoreboardOpen = false;
    this.mobileScoreOpen = false;
    this.ui.setScoreboardOpen(false, this);
    this.ui.showPause(this.mode);
    return true;
  }

  resume() {
    if (this.state !== 'paused') return false;
    this.ui.closeAllModals();
    this.ui.hidePause();
    this.state = 'playing';
    this.input.setEnabled(true);
    this.input.clear();
    return true;
  }

  // Bot AI 通过 game.time 读取对局时间
  get time() {
    return this.matchElapsed;
  }

  // ================= 武器切换 =================
  get currentWeapon() {
    return WEAPON_BY_ID[this.weaponId];
  }

  requestSwitch(id) {
    if (this.state !== 'playing' || !this.player.alive || this.player.climbing) return false;
    if (this.vm.isSwitching) return false;
    if (id === this.weaponId) return false;
    const w = WEAPON_BY_ID[id];
    if (!w) return false;
    this.prevWeaponId = this.weaponId;
    if (WEAPON_BY_ID[this.weaponId]?.slot !== 'melee') this.lastGunId = this.weaponId;
    this.autoReloadAt = 0;
    this.bloom = 0;
    // 每把武器（尤其近战武器）有独立的切换时长：由重量决定
    const ok = this.vm.switchTo(id, { dur: w.switchTime || 0.46 });
    if (ok) this.fireCooldown = Math.max(this.fireCooldown, 0.12);
    return ok;
  }

  // 按携带槽位切换：primary / secondary / melee
  selectSlot(slot) {
    if (this.state !== 'playing' || !this.player.alive) return false;
    if (this.vm.isSwitching) return false;
    const target = this.loadout[slot];
    if (!target || target === this.weaponId) return false;
    return this.requestSwitch(target);
  }

  // 滚轮在已携带的三件武器间循环
  cycleWeapon(dir) {
    if (this.state !== 'playing' || !this.player.alive || this.vm.isSwitching) return false;
    const curSlot = this.currentWeapon ? this.currentWeapon.slot : 'primary';
    const idx = SLOT_ORDER.indexOf(curSlot);
    for (let step = 1; step <= SLOT_ORDER.length; step++) {
      const slot = SLOT_ORDER[(idx + dir * step + SLOT_ORDER.length * step) % SLOT_ORDER.length];
      const target = this.loadout[slot];
      if (target && target !== this.weaponId) return this.requestSwitch(target);
    }
    return false;
  }

  quickKnife() {
    if (this.vm.isSwitching) return;
    const melee = this.loadout.melee;
    if (this.weaponId !== melee) {
      this.requestSwitch(melee);
    } else {
      const back = this.lastGunId && this.lastGunId !== melee ? this.lastGunId : this.loadout.primary;
      this.requestSwitch(back);
    }
  }

  quickSwap() {
    if (this.vm.isSwitching) return;
    let target = this.prevWeaponId;
    if (!target || target === this.weaponId || !this.ammo[target]) {
      const curSlot = this.currentWeapon ? this.currentWeapon.slot : 'primary';
      const idx = SLOT_ORDER.indexOf(curSlot);
      const slot = SLOT_ORDER[(idx + 1) % SLOT_ORDER.length];
      target = this.loadout[slot];
    }
    this.requestSwitch(target);
  }

  _onWeaponSwitched(id) {
    this.weaponId = id;
    if (WEAPON_BY_ID[id]?.slot !== 'melee') this.lastGunId = id;
    this.bloom = 0;
    this.autoReloadAt = 0;
    this.fireCooldown = 0.1;
    const w = WEAPON_BY_ID[id];
    const am = this.ammo[id];
    if (w && am && w.fireMode !== 'melee' && am.mag === 0 && (am.reserve > 0 || this.modeId === 'training')) {
      this.autoReloadAt = this.matchElapsed + 0.14;
    }
  }

  // ================= 换弹 / 检视 =================
  startReload() {
    if (this.state !== 'playing' || !this.player.alive || this.player.climbing) return false;
    const w = this.currentWeapon;
    const am = this.ammo[this.weaponId];
    if (!w || w.fireMode === 'melee' || !am) return false;
    if (this.vm.isSwitching || this.vm.isReloading) return false;
    if (am.mag >= w.mag) return false;
    if (this.modeId !== 'training' && am.reserve <= 0) return false;
    if (this.vm.isInspecting) this.vm.cancelInspect();
    this.autoReloadAt = 0;
    return this.vm.startReload();
  }

  _onReloadComplete(id) {
    if (id !== this.weaponId) return;
    const w = WEAPON_BY_ID[id];
    const am = this.ammo[id];
    if (!w || !am || w.fireMode === 'melee') return;
    const need = w.mag - am.mag;
    if (this.modeId === 'training') {
      am.mag = w.mag;
    } else {
      const take = Math.min(need, am.reserve);
      am.mag += take;
      am.reserve -= take;
    }
  }

  toggleInspect() {
    if (this.state !== 'playing' || !this.player.alive || this.player.climbing) return;
    if (this.vm.isInspecting) {
      this.vm.cancelInspect();
    } else if (!this.vm.isSwitching && !this.vm.isReloading) {
      this.vm.startInspect();
    }
  }

  // ================= 输入处理 =================
  _processInput(dt) {
    const input = this.input;
    const p = this.player;
    // 动作队列（触控按钮）
    let action;
    while ((action = input.consumeAction())) {
      if (action === 'pause') {
        this.callbacks.onPauseRequest?.();
        return;
      }
      if (this.state !== 'playing') return;
      if (action === 'jump') this._jumpRequested = true;
      else if (action === 'crouch') this._onCrouchPressed();
      else if (action === 'reload') this.startReload();
      else if (action === 'inspect') this.toggleInspect();
      else if (action === 'knife') this.quickKnife();
      else if (action === 'throw') this.throwNade();
      else if (action === 'shop') this.openShop();
      else if (action === 'scoreboard') this.mobileScoreOpen = !this.mobileScoreOpen;
      else if (action.startsWith('slot:')) this.selectSlot(action.split(':')[1]);
      else if (action.startsWith('weapon:')) this.requestSwitch(action.split(':')[1]);
    }
    if (this.state !== 'playing') return;

    // 键盘按键（全部通过可自定义键位映射）
    if (input.consumeKey('mute')) this.callbacks.onToggleMute?.();
    if (input.consumeKey('crouch', ['ControlLeft'])) this._onCrouchPressed();
    if (input.consumeKey('reload')) this.startReload();
    if (input.consumeKey('inspect')) this.toggleInspect();
    if (input.consumeKey('quickKnife')) this.quickKnife();
    if (input.consumeKey('quickSwap')) this.quickSwap();
    if (input.consumeKey('slot1')) this.selectSlot('primary');
    if (input.consumeKey('slot2')) this.selectSlot('secondary');
    if (input.consumeKey('slot3')) this.selectSlot('melee');
    if (input.consumeKey('nade')) this.cycleNade();
    if (input.consumeKey('throwNade')) this.throwNade();
    if (input.consumeKey('shop')) this.openShop();
    if (this.state !== 'playing') return;
    if (input.consumeKey('jump')) this._jumpRequested = true;
    if (input.consume('Backspace') && this.modeId === 'training') this.resetTraining();
    const wheel = input.consumeWheel();
    if (Math.abs(wheel) > 8) this.cycleWeapon(wheel > 0 ? 1 : -1);
    // 丢弃未处理的按键，避免积累
    input.justPressed.clear();

    // 视角（开镜时降低灵敏度；狙击镜按倍率进一步降低）
    const look = input.consumeLook();
    const adsKLook = smoothstep(this.vm.adsT);
    // 设置项「开镜划屏」关闭时：触屏开镜状态下忽略划屏视角输入
    const blockAdsLook = input.touchMode && adsKLook > 0.05 && this.settings.adsSwipe === false;
    if ((look.dx !== 0 || look.dy !== 0) && !blockAdsLook) {
      const isTouch = input.touchMode;
      const baseSens = isTouch ? 0.0042 * (this.settings.touchSensitivity ?? 1) : 0.0022 * (this.settings.sensitivity ?? 1);
      const adsK = adsKLook;
      const cw = this.currentWeapon;
      const adsZoom = cw && cw.scope ? clamp(cw.adsFov / 60, 0.25, 0.6) : 0.62;
      // 触屏开镜时保留较高划屏灵敏度（按住瞄准的同时另一只手可顺畅划屏瞄准）
      const zoom = isTouch ? lerp(1, cw && cw.scope ? 0.62 : 0.85, adsK) : lerp(1, adsZoom, adsK);
      p.yaw -= look.dx * baseSens * zoom;
      p.pitch -= look.dy * baseSens * zoom;
      p.pitch = clamp(p.pitch, -1.42, 1.42);
      if (p.yaw > Math.PI) p.yaw -= TAU;
      if (p.yaw < -Math.PI) p.yaw += TAU;
      this.vm.addLook(look.dx, look.dy);
    }

    // 计分板显示
    const sbOpen = this.mobileScoreOpen || (!input.touchMode && input.isActionDown('scoreboard'));
    if (sbOpen !== this.scoreboardOpen) {
      this.scoreboardOpen = sbOpen;
      this.ui.setScoreboardOpen(sbOpen, this);
    }
  }

  resetTraining() {
    if (this.modeId !== 'training') return;
    this.training = { score: 0, shots: 0, hits: 0, headshots: 0, combo: 0, comboTimer: 0, maxCombo: 0, lastHitTime: -99, elapsed: this.training.elapsed };
    this.playerEntity.shots = 0;
    this.playerEntity.hits = 0;
    this.ui.scoreSig = '';
    this.ui.showKillToast('成绩已重置', '重新开始记录命中率与得分', 'streak');
  }

  _jumpRequested = false;

  // ================= 移动 =================
  _updateMovement(dt) {
    const p = this.player;
    const input = this.input;
    if (!p.alive) {
      p.vx = 0;
      p.vz = 0;
      p.vy -= 22 * dt;
      p.slideK = damp(p.slideK, 0, 14, dt);
      this.climbK = 0;
      return;
    }
    // ===== 攀爬状态：先上升后前移，翻上障碍物 / 建筑 =====
    if (p.climbing) {
      const c = p.climbing;
      c.t += dt;
      const k = smoothstep(clamp(c.t / c.dur, 0, 1));
      p.pos.x = lerp(c.fromX, c.toX, k);
      p.pos.z = lerp(c.fromZ, c.toZ, k);
      const ky = smoothstep(clamp(c.t / (c.dur * 0.78), 0, 1));
      p.feetY = lerp(c.fromY, c.toY, ky);
      p.vx = 0;
      p.vz = 0;
      p.vy = 0;
      p.grounded = false;
      const prog = clamp(c.t / c.dur, 0, 1);
      this.climbK = Math.sin(prog * Math.PI);
      this.climbPhase = prog;
      this.speedNorm = 0;
      this.sprinting = false;
      if (c.t >= c.dur) {
        p.pos.x = c.toX;
        p.pos.z = c.toZ;
        p.feetY = c.toY;
        p.grounded = true;
        p.vy = 0;
        p.climbing = null;
        this.climbK = 0;
        this.climbPhase = 0;
        const sup = this.world.supportHeight(p.pos.x, p.pos.z, p.feetY);
        if (sup > p.feetY) p.feetY = sup;
        this.audio.playFootstep(false, 0.85);
      }
      p.crouchT = damp(p.crouchT, 0, 12, dt);
      p.slideK = damp(p.slideK, 0, 14, dt);
      return;
    }
    this.climbK = 0;
    p.slideCd = Math.max(0, p.slideCd - dt);
    // ===== 滑铲状态：高速贴地滑行，可微调方向，可取消起跳 =====
    if (p.slideT > 0) {
      const w0 = this.currentWeapon;
      p.slideT = Math.max(0, p.slideT - dt);
      const sk = clamp(1 - p.slideT / p.slideDur, 0, 1);
      const spd = lerp(p.slideSpeed || 8.2, 3.0, Math.pow(sk, 1.35));
      const turn = (this.moveInputX || 0) * 0.55 * dt;
      if (Math.abs(turn) > 1e-4) {
        const cs = Math.cos(turn);
        const sn = Math.sin(turn);
        const nx = p.slideDirX * cs - p.slideDirZ * sn;
        const nz = p.slideDirX * sn + p.slideDirZ * cs;
        p.slideDirX = nx;
        p.slideDirZ = nz;
      }
      p.vx = p.slideDirX * spd;
      p.vz = p.slideDirZ * spd;
      const moved = this.world.moveWithCollision(p.pos.x, p.pos.z, p.vx * dt, p.vz * dt, 0.42, p.feetY, 1.0, 0.5);
      p.pos.x = moved.x;
      p.pos.z = moved.z;
      const support = this.world.supportHeight(p.pos.x, p.pos.z, p.feetY);
      if (p.grounded) {
        if (support > p.feetY + 0.02) p.feetY = support;
        else if (p.feetY - support > 0.32) { p.grounded = false; p.slideT = 0; }
        else p.feetY = support;
      }
      p.slideK = damp(p.slideK, 1, 16, dt);
      this.speedNorm = clamp(spd / Math.max(1, w0.moveSpeed), 0, 1.35);
      this.sprinting = false;
      p.crouchT = damp(p.crouchT, 0, 12, dt);
      if (this._jumpRequested && p.grounded) {
        p.slideT = 0;
        p.vy = 6.7;
        p.grounded = false;
        p.feetY += 0.03;
        this._jumpRequested = false;
        this.audio.playFootstep(true, 0.7);
      }
      if (p.slideT <= 0) p.slideCd = Math.max(p.slideCd, 0.25);
      return;
    }
    p.slideK = damp(p.slideK, 0, 14, dt);
    const w = this.currentWeapon;
    const adsK = smoothstep(this.vm.adsT);
    // 输入向量
    let mx = 0;
    let mz = 0;
    const kF = (input.isActionDown('forward', ['ArrowUp']) ? 1 : 0) - (input.isActionDown('back', ['ArrowDown']) ? 1 : 0);
    const kR = (input.isActionDown('right', ['ArrowRight']) ? 1 : 0) - (input.isActionDown('left', ['ArrowLeft']) ? 1 : 0);
    if (input.touchMode && (Math.abs(input.moveX) > 0.02 || Math.abs(input.moveY) > 0.02)) {
      mx = input.moveX;
      mz = input.moveY;
    } else if (kF || kR) {
      mx = kR;
      mz = kF;
    }
    const mlen = Math.hypot(mx, mz);
    if (mlen > 1) {
      mx /= mlen;
      mz /= mlen;
    }
    this.moveInputX = mx;
    this.moveInputZ = mz;

    // 冲刺判定
    const shiftHeld = input.isActionDown('sprint') || (input.keyOf('sprint') === 'ShiftLeft' && input.isDown('ShiftRight'));
    const joyMag = Math.hypot(input.moveX, input.moveY);
    const wantSprint = !p.crouch && !input.adsDown && !input.fireDown && !this.vm.isBusy && mz > 0.3 && (
      input.touchMode ? (joyMag > 0.82 && input.moveY > 0.55) : shiftHeld
    );
    this.sprinting = wantSprint && (mlen > 0.2);
    const sprintK = this.sprinting ? 1 : 0;

    // 速度
    let speed = this.sprinting ? w.sprintSpeed : w.moveSpeed;
    if (p.crouch) speed *= 0.55;
    if (adsK > 0.01) speed *= lerp(1, w.adsMoveMult, adsK);
    if (mz < -0.2) speed *= 0.86;
    if (this.vm.isReloading) speed *= 0.92;

    // 相机朝向基向量
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const fx = -sy;
    const fz = -cy;
    const rx = cy;
    const rz = -sy;
    const targetVx = (fx * mz + rx * mx) * speed;
    const targetVz = (fz * mz + rz * mx) * speed;
    const accel = p.grounded ? 14 : 3.6;
    p.vx = damp(p.vx, targetVx, accel, dt);
    p.vz = damp(p.vz, targetVz, accel, dt);

    const height = p.crouch ? 1.25 : 1.78;
    const stepAllow = p.grounded ? 0.56 : 0.3;
    const moved = this.world.moveWithCollision(p.pos.x, p.pos.z, p.vx * dt, p.vz * dt, 0.42, p.feetY, height, stepAllow);
    // 撞墙时衰减速度，避免贴墙滑动迟滞
    const actualDx = moved.x - p.pos.x;
    const actualDz = moved.z - p.pos.z;
    if (dt > 0) {
      p.vx = damp(p.vx, actualDx / dt, 18, dt);
      p.vz = damp(p.vz, actualDz / dt, 18, dt);
    }
    p.pos.x = moved.x;
    p.pos.z = moved.z;

    // 跳跃 / 攀爬：面向可攀爬的墙体、箱子、平台时按跳跃自动翻越
    if (this._jumpRequested) {
      if (p.grounded) {
        if (!this._tryClimb()) {
          if (p.crouch) p.crouch = false;
          p.vy = 6.7;
          p.grounded = false;
          p.feetY += 0.03;
          this.audio.playFootstep(true, 0.7);
        }
      }
      this._jumpRequested = false;
    }

    // 垂直支撑
    const support = this.world.supportHeight(p.pos.x, p.pos.z, p.feetY);
    if (p.grounded) {
      const diff = support - p.feetY;
      if (diff > 0.02) p.feetY = support;
      else if (diff < -0.02) {
        if (-diff <= 0.62) p.feetY = support;
        else {
          p.grounded = false;
          p.vy = 0;
        }
      }
    } else {
      p.vy -= 21 * dt;
      p.feetY += p.vy * dt;
      if (p.feetY <= support && p.vy <= 0) {
        const impact = -p.vy;
        p.feetY = support;
        p.vy = 0;
        p.grounded = true;
        p.landVel -= clamp(impact * 0.055, 0.18, 1.15);
        this.vm.triggerLand(clamp(impact / 8, 0.3, 1.3));
      }
    }

    // 蹲伏高度过渡
    p.crouchT = damp(p.crouchT, p.crouch ? 1 : 0, 12, dt);

    // 移动速度归一化（用于武器晃动/准星扩散/脚步声）
    const horizSpeed = Math.hypot(p.vx, p.vz);
    const normSpeed = clamp(horizSpeed / Math.max(1, w.moveSpeed), 0, 1.35);
    this.speedNorm = normSpeed;
    if (p.grounded && horizSpeed > 0.8) {
      p.stepAcc += horizSpeed * dt;
      const stepLen = this.sprinting ? 2.75 : 2.15;
      if (p.stepAcc >= stepLen) {
        p.stepAcc = 0;
        this.audio.playFootstep(this.sprinting, 1.0);
      }
    } else if (horizSpeed < 0.3) {
      p.stepAcc = Math.min(p.stepAcc, 1.2);
    }

    // 落地弹簧
    p.landVel += (-p.landDip * 130 - p.landVel * 16) * dt;
    p.landDip += p.landVel * dt;
  }

  // ================= 战斗 =================
  getSpreadDeg() {
    const w = this.currentWeapon;
    if (!w || w.fireMode === 'melee') return 0;
    const p = this.player;
    const adsK = smoothstep(this.vm.adsT);
    let spread = lerp(w.hipSpread, w.adsSpread, adsK);
    spread += this.bloom * (1 - adsK * 0.45);
    spread += w.moveSpread * clamp(this.speedNorm, 0, 1.2) * (1 - adsK * 0.4);
    if (!p.grounded) spread += w.airSpread;
    if (p.crouch) spread *= 0.82;
    if (p.slideK > 0.3) spread += 0.85 * (1 - adsK * 0.75);
    return spread;
  }

  getCrosshairGap() {
    const w = this.currentWeapon;
    if (!w || w.fireMode === 'melee') return 0;
    return clamp(4 + this.getSpreadDeg() * 8.5, 5, 36);
  }

  _viewOrigin() {
    const p = this.player;
    const eye = lerp(EYE_STAND, EYE_CROUCH, smoothstep(p.crouchT));
    return _v1.set(p.pos.x, p.feetY + eye, p.pos.z);
  }

  _viewBasis() {
    const p = this.player;
    const yaw = p.yaw + this.recoilYaw;
    const pitch = p.pitch + this.recoilPitch;
    const cp = Math.cos(pitch);
    const forward = new THREE.Vector3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp).normalize();
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    return { forward, right, up };
  }

  _updateCombat(dt) {
    const p = this.player;
    const input = this.input;
    const w = this.currentWeapon;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.recoilPitch = damp(this.recoilPitch, 0, 8, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 8, dt);
    this.camPunch = damp(this.camPunch, 0, 14, dt);
    this.headPunch = damp(this.headPunch, 0, 16, dt);
    if (this.matchElapsed - this.lastShotTime > 0.16 && w) {
      this.bloom = damp(this.bloom, 0, w.bloomRecover || 4, dt);
    }
    if (!p.alive || p.climbing) {
      input.consumeFirePress();
      return;
    }
    if (this.modeId === 'attack' && this.attack && this.attack.roundState !== 'live' && this.attack.roundState !== 'planted') {
      input.consumeFirePress();
      return;
    }

    // 自动换弹
    if (this.autoReloadAt > 0 && this.matchElapsed >= this.autoReloadAt) {
      if (this.vm.isInspecting || this.vm.isSwitching) {
        this.autoReloadAt = this.matchElapsed + 0.2;
      } else if (this.vm.isReloading) {
        this.autoReloadAt = 0;
      } else {
        this.autoReloadAt = 0;
        this.startReload();
      }
    }

    const edge = input.consumeFirePress();
    const wantShoot = w.fireMode === 'auto' ? (input.fireDown || edge) : edge;
    if (wantShoot) {
      if (this.vm.isInspecting) this.vm.cancelInspect();
      if (this.vm.isSwitching || this.vm.isReloading) return;
      if (this.fireCooldown > 0) return;
      if (w.fireMode === 'melee') {
        this.tryKnife();
      } else {
        this.tryFireGun();
      }
    }
  }

  tryFireGun() {
    const p = this.player;
    const w = this.currentWeapon;
    const am = this.ammo[this.weaponId];
    if (!w || !am || w.fireMode === 'melee') return;
    if (am.mag <= 0) {
      if (am.reserve > 0 || this.modeId === 'training') {
        this.startReload();
      } else {
        this.audio.playEmpty();
        this.fireCooldown = 0.18;
      }
      return;
    }
    am.mag--;
    this.fireCooldown = 60 / w.rpm;
    this.lastShotTime = this.matchElapsed;
    p.shots++;
    this.playerEntity.shots++;
    if (this.modeId === 'training') this.training.shots++;

    const origin = this._viewOrigin().clone();
    const { forward, right, up } = this._viewBasis();
    const spreadRad = (this.getSpreadDeg() * Math.PI) / 180;
    const ang = Math.tan(spreadRad * Math.sqrt(Math.random()));
    const phi = Math.random() * TAU;
    const dir = forward.clone().addScaledVector(right, Math.cos(phi) * ang).addScaledVector(up, Math.sin(phi) * ang).normalize();

    const maxRange = w.range;
    const worldHit = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxRange, false);
    const worldT = worldHit ? worldHit.t : maxRange;

    // 命中检测：敌方 Bot / 靶标
    let bestEntity = null;
    let bestT = worldT;
    const excludeAllies = TEAM_MODES.has(this.modeId);
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (excludeAllies && bot.team === this.playerEntity.team) continue;
      if (this.matchElapsed < bot.spawnProtectUntil) continue;
      const hit = this._raycastBot(bot, origin, dir, bestT, 0);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        bestEntity = { type: 'bot', bot, zone: hit.zone };
      }
    }
    if (this.modeId === 'training') {
      for (const target of this.targets) {
        if (!target.hittable) continue;
        const hit = this._raycastTarget(target, origin, dir, bestT, 0);
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          bestEntity = { type: 'target', target, zone: hit.zone };
        }
      }
    }

    const hitPoint = origin.clone().addScaledVector(dir, bestT);
    const adsK = smoothstep(this.vm.adsT);
    const muzzleStart = origin.clone()
      .addScaledVector(right, lerp(0.17, 0.05, adsK))
      .addScaledVector(up, lerp(-0.14, -0.07, adsK))
      .addScaledVector(forward, 0.58);
    this.effects.spawnTracer(muzzleStart, hitPoint, { color: 0xffe2a8, width: 0.018, life: 0.075 });

    if (bestEntity && bestEntity.type === 'bot') {
      const dist = bestT;
      const falloff = lerp(1, w.minFalloff, clamp((dist - w.falloffStart) / Math.max(1, w.falloffEnd - w.falloffStart), 0, 1));
      const zoneMult = bestEntity.zone === 'head' ? w.headMult : ZONES[bestEntity.zone].mult;
      const dmg = w.damage * zoneMult * falloff;
      this._applyBotDamage(bestEntity.bot, dmg, bestEntity.zone, w.id, hitPoint, dir, {});
    } else if (bestEntity && bestEntity.type === 'target') {
      const pts = this._applyTargetHit(bestEntity.target, bestEntity.zone, hitPoint, dir, w.id, false);
    } else if (worldHit) {
      const n = _v2.set(worldHit.nx, worldHit.ny, worldHit.nz);
      this.effects.spawnDecal(hitPoint, n, 0.16);
      this.effects.spawnSpark(hitPoint, n, { count: 4, color: 0xffc878, speed: 2.8, size: 0.1, dust: false });
      this.effects.spawnSpark(hitPoint, n, { count: 2, color: 0xcdbfae, speed: 1.2, size: 0.22, dust: true });
      if (bestT < 45) this.audio.playImpact();
    }

    // 开火反馈
    this.vm.onFire(w);
    this.audio.playGun(w.sfx || w.id);
    this.recoilPitch += w.recoilPitch * randRange(0.86, 1.15);
    this.recoilYaw += randRange(-w.recoilYaw, w.recoilYaw);
    this.camPunch -= w.category === 'pistol' ? 1.2 : w.category === 'sniper' ? 1.8 : 0.7;
    this.addShake(w.shake, 0.075);
    this.bloom = Math.min(w.bloomMax, this.bloom + w.bloomPerShot);

    // 抛壳
    const camPos = origin.clone();
    this.effects.spawnShell(
      camPos.clone().addScaledVector(right, 0.17).addScaledVector(up, -0.12).addScaledVector(forward, 0.42),
      right, up, forward.clone().negate(), forward
    );

    // 空弹匣自动换弹
    if (am.mag === 0 && (am.reserve > 0 || this.modeId === 'training')) {
      this.autoReloadAt = this.matchElapsed + 0.16;
    }
  }

  _raycastBot(bot, origin, dir, maxT, extraR = 0) {
    const c = Math.cos(bot.yaw);
    const s = Math.sin(bot.yaw);
    let best = null;
    let bestT = maxT;
    for (const hb of HITBOX_DEFS) {
      const hx = bot.pos.x + hb.x * c + hb.z * s;
      const hz = bot.pos.z - hb.x * s + hb.z * c;
      const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hx, hb.y, hz, hb.r + extraR);
      if (t >= 0 && t < bestT) {
        bestT = t;
        best = { t, zone: hb.zone, point: new THREE.Vector3(origin.x + dir.x * t, origin.y + dir.y * t, origin.z + dir.z * t) };
      }
    }
    return best;
  }

  _raycastTarget(target, origin, dir, maxT, extraR = 0) {
    let best = null;
    let bestT = maxT;
    for (const hb of target.hitZones) {
      const t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hb.x, hb.y, hb.z, hb.r + extraR);
      if (t >= 0 && t < bestT) {
        bestT = t;
        best = { t, zone: hb.zone, point: new THREE.Vector3(origin.x + dir.x * t, origin.y + dir.y * t, origin.z + dir.z * t) };
      }
    }
    return best;
  }

  _playerHitboxes() {
    const p = this.player;
    const c = smoothstep(p.crouchT);
    const fy = p.feetY;
    const x = p.pos.x;
    const z = p.pos.z;
    return [
      { zone: 'head', x, y: fy + lerp(1.66, 1.08, c), z, r: 0.205 },
      { zone: 'chest', x, y: fy + lerp(1.31, 0.83, c), z, r: 0.3 },
      { zone: 'abdomen', x, y: fy + lerp(1.02, 0.63, c), z, r: 0.27 },
      { zone: 'arms', x: x + 0.34, y: fy + lerp(1.32, 0.84, c), z, r: 0.13 },
      { zone: 'arms', x: x - 0.34, y: fy + lerp(1.32, 0.84, c), z, r: 0.13 },
      { zone: 'legs', x: x - 0.13, y: fy + 0.62, z, r: 0.17 },
      { zone: 'legs', x: x + 0.13, y: fy + 0.62, z, r: 0.17 },
      { zone: 'legs', x: x - 0.13, y: fy + 0.28, z, r: 0.15 },
      { zone: 'legs', x: x + 0.13, y: fy + 0.28, z, r: 0.15 },
    ];
  }

  _applyBotDamage(bot, dmg, zone, weaponId, point, dir, opts = {}) {
    const res = bot.takeDamage(dmg, this.playerEntity, zone, weaponId, this);
    const screen = this.projectPoint(point);
    if (res.blocked) {
      if (screen) this.ui.spawnFloatingText(screen.x, screen.y, '部署保护', 'info');
      return res;
    }
    const headshot = zone === 'head';
    const pe = this.playerEntity;
    if (!opts.isKnife) pe.hits++;
    pe.damageDealt += res.damage;
    this.player.damageDealt = pe.damageDealt;
    this.player.hits = pe.hits;
    // 命中特效
    const back = _v2.set(-dir.x, 0.35, -dir.z).normalize();
    this.effects.spawnHitBurst(point, headshot ? 0xffd15c : 0xff9a4a);
    this.effects.spawnSpark(point, back, { count: headshot ? 8 : 5, color: headshot ? 0xffd15c : 0xff8a5a, speed: 3.4, size: 0.11, gravity: -8 });
    this.ui.showHitmarker(headshot, res.killed);
    if (screen) {
      const label = zone === 'head' ? '爆头' : opts.backstab ? '背刺' : (ZONES[zone]?.label || '命中');
      const text = res.killed ? `${label} ${res.damage} · 击倒` : `${label} ${res.damage}`;
      this.ui.spawnFloatingText(screen.x, screen.y - 10, text, headshot ? 'head' : res.killed ? 'kill' : '');
    }
    this.audio.playHit(headshot, res.killed);
    if (headshot) {
      this.addShake(0.055, 0.34);
      this.headPunch += 0.012;
      if (navigator.vibrate) { try { navigator.vibrate(38); } catch (e) { /* ignore */ } }
    }
    if (res.killed) this.addShake(0.026, 0.16);
    return res;
  }

  _applyTargetHit(target, zone, point, dir, weaponId, isKnife) {
    if (!target.hit(zone)) return 0;
    const tr = this.training;
    if (tr.combo > 0 && this.matchElapsed - tr.lastHitTime <= 2.4) tr.combo++;
    else tr.combo = 1;
    tr.lastHitTime = this.matchElapsed;
    tr.maxCombo = Math.max(tr.maxCombo, tr.combo);
    const mult = tr.combo >= 5 ? 2.0 : tr.combo === 4 ? 1.8 : tr.combo === 3 ? 1.5 : tr.combo === 2 ? 1.2 : 1.0;
    const base = ZONES[zone].training;
    const pts = Math.round(base * mult);
    tr.score += pts;
    if (!isKnife) {
      tr.hits++;
      this.playerEntity.hits++;
      this.player.hits = this.playerEntity.hits;
    }
    const headshot = zone === 'head';
    if (headshot) {
      tr.headshots++;
      this.playerEntity.headshots++;
      this.player.headshots = this.playerEntity.headshots;
    }
    const screen = this.projectPoint(point);
    const back = _v2.set(-dir.x, 0.35, -dir.z).normalize();
    this.effects.spawnHitBurst(point, headshot ? 0xffd15c : 0xffb878);
    this.effects.spawnSpark(point, back, { count: headshot ? 8 : 4, color: headshot ? 0xffd15c : 0xffc078, speed: 3.0, size: 0.11, gravity: -8 });
    this.ui.showHitmarker(headshot, false);
    if (screen) {
      const comboText = mult > 1 ? ` ×${mult.toFixed(1)}` : '';
      this.ui.spawnFloatingText(screen.x, screen.y - 10, `+${pts} ${ZONES[zone].label}${comboText}`, headshot ? 'score-head' : 'score');
      if (tr.combo >= 2) this.ui.spawnFloatingText(screen.x, screen.y - 42, `连击 ×${tr.combo}`, 'info');
    }
    this.audio.playTargetPop();
    this.audio.playHit(headshot, false);
    if (headshot) {
      this.addShake(0.055, 0.34);
      this.headPunch += 0.012;
      if (navigator.vibrate) { try { navigator.vibrate(38); } catch (e) { /* ignore */ } }
    }
    return pts;
  }

  tryKnife() {
    const w = this.currentWeapon;
    if (!w || w.fireMode !== 'melee') return;
    this.fireCooldown = 60 / w.rpm;
    this.lastShotTime = this.matchElapsed;
    this.vm.onKnifeSwing();
    this.audio.playKnifeSwing();
    const origin = this._viewOrigin().clone();
    const { forward, right, up } = this._viewBasis();
    const range = w.range;
    const worldHit = this.world.raycast(origin.x, origin.y, origin.z, forward.x, forward.y, forward.z, range + 0.3, false);
    const worldT = worldHit ? worldHit.t : range + 0.3;

    let bestBot = null;
    let bestBotT = worldT;
    let bestBotZone = 'chest';
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (TEAM_MODES.has(this.modeId) && bot.team === this.playerEntity.team) continue;
      if (this.matchElapsed < bot.spawnProtectUntil) continue;
      const hit = this._raycastBot(bot, origin, forward, bestBotT, 0.16);
      if (hit && hit.t < bestBotT) {
        bestBotT = hit.t;
        bestBot = bot;
        bestBotZone = hit.zone;
      }
    }
    let bestTarget = null;
    let bestTargetT = bestBotT;
    let bestTargetZone = 'chest';
    if (this.modeId === 'training') {
      for (const target of this.targets) {
        if (!target.hittable) continue;
        const hit = this._raycastTarget(target, origin, forward, bestTargetT, 0.16);
        if (hit && hit.t < bestTargetT) {
          bestTargetT = hit.t;
          bestTarget = target;
          bestTargetZone = hit.zone;
        }
      }
    }

    if (bestBot) {
      const point = origin.clone().addScaledVector(forward, bestBotT);
      const head = bestBotZone === 'head';
      // 背刺判定：目标背对玩家
      const botFx = Math.sin(bestBot.yaw);
      const botFz = Math.cos(bestBot.yaw);
      const toPx = this.player.pos.x - bestBot.pos.x;
      const toPz = this.player.pos.z - bestBot.pos.z;
      const len = Math.hypot(toPx, toPz) || 1;
      const dot = (botFx * toPx + botFz * toPz) / len;
      const backstab = !head && dot < -0.25;
      let dmg = w.damage * (head ? w.headMult : ZONES[bestBotZone].mult);
      if (backstab) dmg *= 1.35;
      const res = this._applyBotDamage(bestBot, dmg, bestBotZone, w.id, point, forward, { isKnife: true, backstab });
      if (res.hit) {
        this.audio.playKnifeHit(head);
        this.addShake(head ? 0.065 : 0.04, 0.28);
      }
    } else if (bestTarget) {
      const point = origin.clone().addScaledVector(forward, bestTargetT);
      this._applyTargetHit(bestTarget, bestTargetZone, point, forward, w.id, true);
      this.audio.playKnifeHit(bestTargetZone === 'head');
    } else if (worldHit) {
      const point = origin.clone().addScaledVector(forward, worldHit.t);
      const n = _v2.set(worldHit.nx, worldHit.ny, worldHit.nz);
      this.effects.spawnSpark(point, n, { count: 3, color: 0xffd0a0, speed: 2.2, size: 0.09 });
    }
  }

  // ================= AI 枪械射击 =================
  fireBotShot(bot, target) {
    const now = this.matchElapsed;
    const profile = bot.profile;
    bot.lastFireTime = now;
    const muzzle = bot.getMuzzleWorld(new THREE.Vector3());
    const aim = target.getAimPoint(new THREE.Vector3());
    aim.y += randRange(0.02, 0.16);
    const dir = aim.clone().sub(muzzle).normalize();
    // 散布
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    let spreadDeg = profile.spread * (bot.moving ? 1.12 : 1.0);
    if (target.isPlayer && target.isPlayer) {
      const ps = Math.hypot(this.player.vx, this.player.vz);
      if (ps > 4.5) spreadDeg *= 1.16;
      if (this.player.crouch) spreadDeg *= 0.92;
    }
    const spreadRad = (spreadDeg * Math.PI) / 180;
    const ang = Math.tan(spreadRad * Math.sqrt(Math.random()));
    const phi = Math.random() * TAU;
    dir.addScaledVector(right, Math.cos(phi) * ang).addScaledVector(up, Math.sin(phi) * ang).normalize();

    const worldHit = this.world.raycast(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, 115, false);
    const worldT = worldHit ? worldHit.t : 115;

    // 实体命中检测（玩家 + 其他 Bot）
    let best = null;
    let bestT = worldT;
    const teamMode = TEAM_MODES.has(this.modeId);
    const skipTeam = teamMode ? bot.team : null;
    // 玩家（团队/攻防模式中 ALPHA 队友不会误伤玩家）
    const canHitPlayer = !teamMode || bot.team !== 'alpha';
    if (canHitPlayer && this.playerEntity.alive && now >= this.playerEntity.spawnProtectUntil) {
      for (const hb of this._playerHitboxes()) {
        const t = raySphere(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, hb.x, hb.y, hb.z, hb.r);
        if (t >= 0 && t < bestT) {
          bestT = t;
          best = { type: 'player', zone: hb.zone };
        }
      }
    }
    // 其他 Bot（FFA 可误伤，团队模式不打友军）
    for (const other of this.bots) {
      if (other === bot || !other.alive) continue;
      if (skipTeam && other.team === skipTeam) continue;
      if (now < other.spawnProtectUntil) continue;
      const hit = this._raycastBot(other, muzzle, dir, bestT, 0);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        best = { type: 'bot', bot: other, zone: hit.zone };
      }
    }

    const endPoint = muzzle.clone().addScaledVector(dir, Math.min(bestT, 90));
    const isAlly = this.modeId === 'team' && bot.team === 'alpha';
    this.effects.spawnTracer(muzzle, endPoint, { color: isAlly ? 0x86e7ff : 0xffa66a, width: 0.015, life: 0.07 });
    this.effects.spawnMuzzleFlash(muzzle, 0.5, 0xffcf95);

    const camPos = this.camera.position;
    const distToPlayer = Math.hypot(muzzle.x - camPos.x, muzzle.y - camPos.y, muzzle.z - camPos.z);
    const yaw = this.player.yaw;
    const pan = clamp((dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw)) * 0.9, -0.9, 0.9);
    this.audio.playBotGun(distToPlayer, pan, bot.isSmg ? 'smg' : 'bot');

    if (best && best.type === 'player') {
      const dist = bestT;
      const falloff = clamp(1.14 - dist / 95, 0.62, 1.0);
      const zoneMult = best.zone === 'head' ? 1.5 : best.zone === 'legs' ? 0.72 : best.zone === 'abdomen' ? 0.9 : best.zone === 'arms' ? 0.8 : 1.0;
      const dmg = profile.damage * zoneMult * falloff;
      const point = muzzle.clone().addScaledVector(dir, bestT);
      this.effects.spawnSpark(point, new THREE.Vector3(-dir.x, 0.4, -dir.z).normalize(), { count: 3, color: 0xff7a62, speed: 2.2, size: 0.09 });
      this._applyPlayerDamage(dmg, bot, best.zone, best.zone === 'head');
    } else if (best && best.type === 'bot') {
      const victim = best.bot;
      const dist = bestT;
      const falloff = clamp(1.1 - dist / 100, 0.65, 1.0);
      const zoneMult = best.zone === 'head' ? 1.35 : best.zone === 'legs' ? 0.7 : 1.0;
      const dmg = profile.damage * zoneMult * falloff;
      const point = muzzle.clone().addScaledVector(dir, bestT);
      this.effects.spawnHitBurst(point, 0xffa46a);
      victim.takeDamage(dmg, bot, best.zone, bot.isSmg ? 'smg' : 'rifle', this);
    } else if (worldHit) {
      const n = _v3.set(worldHit.nx, worldHit.ny, worldHit.nz);
      this.effects.spawnDecal(endPoint, n, 0.13);
      this.effects.spawnSpark(endPoint, n, { count: 3, color: 0xffc878, speed: 2.4, size: 0.09 });
      if (distToPlayer < 22) this.audio.playImpact();
    }
  }

  // ================= 玩家受伤 / 击杀 =================
  _applyPlayerDamage(dmg, attacker, zone, headshot) {
    const p = this.player;
    if (!p.alive) return;
    if (this.matchElapsed < p.spawnProtectUntil) return;
    if (this.debugGod) return;
    // 护甲减伤：护甲吸收部分伤害并消耗耐久；头盔降低爆头伤害
    let final = dmg;
    if (p.armor > 0) {
      let reduce = 0.25;
      if (headshot) reduce = p.helmet ? 0.45 : 0.15;
      else if (zone === 'chest' || zone === 'abdomen') reduce = 0.42;
      const absorbed = final * reduce;
      final -= absorbed;
      p.armor = Math.max(0, p.armor - absorbed * 1.15);
      if (p.armor <= 0) {
        p.armor = 0;
        p.helmet = false;
      }
    }
    const value = Math.max(1, Math.round(final));
    p.hp = Math.max(0, p.hp - value);
    p.lastDamageTime = this.matchElapsed;
    this.playerEntity.hp = p.hp;
    this.ui.flashDamage(headshot);
    this.addShake(headshot ? 0.085 : 0.036, headshot ? 0.36 : 0.2);
    this.audio.playHurt(headshot);
    if (headshot && navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* ignore */ } }
    if (attacker && attacker.pos) {
      const dx = attacker.pos.x - p.pos.x;
      const dz = attacker.pos.z - p.pos.z;
      const len = Math.hypot(dx, dz) || 1;
      const fx = -Math.sin(p.yaw);
      const fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      const rel = Math.atan2((dx / len) * rx + (dz / len) * rz, (dx / len) * fx + (dz / len) * fz);
      this.ui.showDamageDirection(rel, headshot);
    }
    if (p.hp <= 0) {
      this._playerDie(attacker, attacker && attacker.isBot ? (attacker.isSmg ? 'smg' : 'rifle') : 'rifle', zone);
    }
  }

  _playerDie(killer, weaponId, zone) {
    const p = this.player;
    const pe = this.playerEntity;
    if (!p.alive) return;
    p.alive = false;
    p.deaths = pe.deaths + 1;
    p.respawnAt = this.matchElapsed + (this.mode.respawn || 2.6);
    p.deathAt = this.matchElapsed;
    this.deathRoll = Math.random() < 0.5 ? -1 : 1;
    this.vm.cancelInspect();
    this.vm.cancelReload();
    this.autoReloadAt = 0;
    this.bloom = 0;
    this.scoped = false;
    this.adsWanted = false;
    p.armor = 0;
    p.helmet = false;
    p.slideT = 0;
    p.slideK = 0;
    p.climbing = null;
    this.input.fireDown = false;
    this.input.releaseAds();
    const weaponName = WEAPON_BY_ID[weaponId]?.name || weaponId;
    this.ui.showRespawn(killer && killer.name ? killer.name : '敌人', weaponName, { attack: this.modeId === 'attack' });
    this.ui.setInspectTag(false);
    // 记入击杀
    this.registerKill(killer, pe, weaponId, zone);
    p.deaths = pe.deaths;
  }

  registerKill(killer, victim, weaponId, zone) {
    const headshot = zone === 'head';
    const pe = this.playerEntity;
    const killerIsPlayer = killer && killer.isPlayer;
    const victimIsPlayer = victim && victim.isPlayer;
    const validKiller = killer && killer !== victim;

    // 击杀者统计
    if (validKiller) {
      killer.kills = (killer.kills || 0) + 1;
      killer.streak = (killer.streak || 0) + 1;
      if (headshot) killer.headshots = (killer.headshots || 0) + 1;
      if (killerIsPlayer) {
        pe.kills = killer.kills;
        pe.streak = killer.streak;
        pe.headshots = killer.headshots || 0;
        pe.bestStreak = Math.max(pe.bestStreak || 0, killer.streak);
        this.player.kills = pe.kills;
        this.player.headshots = pe.headshots;
        this.player.bestStreak = pe.bestStreak;
        // 击杀回复备弹
        const w = WEAPON_BY_ID[this.weaponId];
        const am = this.ammo[this.weaponId];
        if (w && am && w.fireMode !== 'melee') {
          am.reserve = Math.min(w.reserve, am.reserve + Math.ceil(w.reserve * 0.25));
        }
        // 攻防模式击杀奖励金钱
        if (!this.moneyFree) {
          this.money = Math.min(ATTACK_ECONOMY.maxMoney, this.money + ATTACK_ECONOMY.killReward);
        }
      }
    }
    // 受害者统计
    if (victimIsPlayer) {
      pe.deaths = (pe.deaths || 0) + 1;
      pe.streak = 0;
      this.player.deaths = pe.deaths;
    } else if (victim) {
      victim.streak = 0;
    }
    // 团队得分
    if (this.modeId === 'team' && validKiller && killer.team && killer.team !== victim.team) {
      if (killer.team === 'alpha') this.teamScores.alpha++;
      else if (killer.team === 'bravo') this.teamScores.bravo++;
    }
    const kfTeam = TEAM_MODES.has(this.modeId);

    const wname = WEAPON_BY_ID[weaponId]?.name || weaponId;
    const kName = killer ? (killerIsPlayer ? 'GHOST-01（你）' : killer.name) : '环境';
    const vName = victimIsPlayer ? 'GHOST-01（你）' : (victim && victim.name) || '敌人';
    const kTeam = killer ? killer.team : null;
    const vTeam = victim ? victim.team : null;
    this.ui.addKillfeed({
      killerName: kName,
      killerColor: killer && killer.color,
      victimName: vName,
      victimColor: victim && victim.color,
      weaponName: wname,
      headshot,
      playerKiller: killerIsPlayer,
      playerVictim: victimIsPlayer,
      allyKiller: kfTeam && kTeam === 'alpha' && !killerIsPlayer,
      allyVictim: kfTeam && vTeam === 'alpha' && !victimIsPlayer,
      enemyKiller: kfTeam && kTeam === 'bravo',
      enemyVictim: kfTeam && vTeam === 'bravo',
    });

    // 玩家击杀播报
    if (killerIsPlayer && validKiller && !victimIsPlayer) {
      const now = this.matchElapsed;
      if (now - this.lastKillTime < 3.2) this.multiKill++;
      else this.multiKill = 1;
      this.lastKillTime = now;
      const streak = pe.streak;
      let title = '击倒敌人';
      let sub = `${victim.name} // 击杀 +1`;
      let type = '';
      if (this.multiKill >= 2) {
        const names = ['', '', '双杀', '三杀', '四杀', '五杀'];
        title = names[Math.min(5, this.multiKill)] || `${this.multiKill} 连杀`;
        sub = `${victim.name} 已击倒 // 连续击杀 ${this.multiKill} 人`;
        type = 'multi';
      } else if (headshot) {
        title = '爆头击杀';
        sub = `${victim.name} // 精准命中头部`;
        type = 'head';
      } else if (streak >= 3) {
        title = streak >= 8 ? '无人能挡' : streak >= 5 ? '压制全场' : '连杀 ×3';
        sub = `连续击杀 ${streak} 人`;
        type = 'streak';
      }
      this.ui.showKillToast(title, sub, type);
      this.audio.playKillConfirm();
    }
  }

  addShake(amp, dur) {
    const cur = this.shake.time > 0 ? this.shake.amp * (this.shake.time / this.shake.dur) : 0;
    if (amp >= cur) {
      this.shake.amp = amp;
      this.shake.time = dur;
      this.shake.dur = dur;
      this.shake.seed = Math.random() * 10;
    }
  }

  // ================= 目标选择 =================
  getEnemiesFor(bot) {
    if (this.modeId === 'training') return [];
    const list = [];
    if (this.modeId === 'ffa' || this.modeId === 'duel') {
      list.push(this.playerEntity);
      for (const b of this.bots) if (b !== bot) list.push(b);
    } else if (bot.team === 'alpha') {
      for (const b of this.bots) if (b.team === 'bravo') list.push(b);
    } else {
      for (const b of this.bots) if (b.team === 'alpha') list.push(b);
      list.push(this.playerEntity);
    }
    return list;
  }

  respawnPlayer() {
    const sp = this.modeId === 'duel' ? this._chooseDuelSpawn('alpha') : this._chooseSpawnFor(this.playerEntity.team);
    this._spawnPlayer(sp, 2.2, false);
    this.audio.playSpawn();
    this.ui.showKillToast('重新部署', this.modeId === 'duel' ? '已重返单挑竞技场' : '已重返黑港战场', 'streak');
  }

  respawnBot(bot) {
    const sp = this.modeId === 'duel' ? this._chooseDuelSpawn('bravo') : this._chooseSpawnFor(bot.team);
    const f = this._facingCenter(sp.x, sp.z);
    bot.respawn(sp.x, sp.z, f.botYaw, this);
  }

  // ================= 主更新 =================
  update(dt) {
    this.worldTime += dt;
    if (this.state === 'menu') {
      this.menuTime += dt;
      this._updateMenuCamera(dt);
      this.world.update(dt, this.worldTime, this.camera);
      this.effects.update(dt);
      return;
    }
    if (this.state === 'playing') {
      this._updatePlaying(dt);
      this.world.update(dt, this.worldTime, this.camera);
      this.effects.update(dt);
      return;
    }
    this.world.update(dt, this.worldTime, this.camera);
  }

  _updateMenuCamera(dt) {
    const t = this.menuTime;
    const ang = t * 0.045 + 0.55;
    const r = 62;
    this.camera.position.set(Math.cos(ang) * r, 23 + Math.sin(t * 0.11) * 2.2, Math.sin(ang) * r);
    this.camera.lookAt(0, 4.0, 0);
    this.camera.rotation.order = 'YXZ';
  }

  _updatePlaying(dt) {
    const p = this.player;
    const pe = this.playerEntity;

    // 时间推进
    this.matchElapsed += dt;
    if (this.mode.duration > 0) {
      this.timeLeft = Math.max(0, this.mode.duration - this.matchElapsed);
    } else if (this.modeId === 'attack') {
      // 攻防模式的 timeLeft 由 _updateAttack 维护（购买 / 回合 / 炸弹倒计时）
    } else {
      this.training.elapsed = this.matchElapsed;
    }

    // 玩家重生（攻防模式按回合重生，不自动复活）
    if (this.modeId !== 'attack' && !p.alive && this.matchElapsed >= p.respawnAt) {
      this.respawnPlayer();
    }

    this._processInput(dt);
    if (this.state !== 'playing') return;

    // 攻防模式回合状态机
    if (this.modeId === 'attack') {
      this._updateAttack(dt);
      if (this.state !== 'playing') return;
    }

    // 视角与移动
    this._updateMovement(dt);
    this._updateCombat(dt);
    this._updateProjectiles(dt);

    // 靶标
    if (this.modeId === 'training') {
      for (const t of this.targets) t.update(dt, this.matchElapsed);
      if (this.training.combo > 0 && this.matchElapsed - this.training.lastHitTime > 2.4) {
        this.training.combo = 0;
      }
    }

    // Bot 更新与复活（攻防模式购买 / 回合结束阶段 Bot 原地待命）
    const botsFrozen = this.modeId === 'attack' && this.attack && (this.attack.roundState === 'buy' || this.attack.roundState === 'ended');
    if (!botsFrozen) {
      for (const bot of this.bots) {
        bot.update(dt, this);
        if (this.modeId !== 'attack' && !bot.alive && this.matchElapsed >= bot.respawnAt && bot.respawnAt > 0) {
          this.respawnBot(bot);
        }
      }
    }

    // 视图模型（滑铲过程中同样允许开镜）
    const adsWanted = this.input.adsDown && p.alive && !p.climbing;
    this.vm.update(dt, {
      ads: adsWanted,
      sprinting: this.sprinting,
      speedNorm: this.speedNorm,
      grounded: p.grounded,
      slide: p.slideK,
      climb: this.climbK,
      climbPhase: this.climbPhase,
    });
    // 狙击枪开镜：进入瞄准镜视野并隐藏枪械模型，视野通透
    const curW = this.currentWeapon;
    this.scoped = !!(p.alive && curW && curW.scope && smoothstep(this.vm.adsT) > 0.7 && !this.vm.isSwitching && !this.vm.isReloading && !p.climbing);

    // 相机
    this._updateCamera(dt, false);

    // 名牌
    for (const bot of this.bots) bot.updateNameplate(this, dt);

    // 结束条件
    if (this.modeId === 'duel') {
      const target = this.duelTarget || MODES.duel.killTarget || 8;
      const rival = this.bots[0];
      if (pe.kills >= target || (rival && rival.kills >= target)) {
        this._endMatch();
        return;
      }
    }
    if (this.mode.duration > 0 && this.timeLeft <= 0) {
      this._endMatch();
      return;
    }

    this.ui.updateHUD(this);
  }

  _updateCamera(dt, snap = false) {
    const p = this.player;
    const cam = this.camera;
    cam.rotation.order = 'YXZ';
    const w = this.currentWeapon;
    const adsK = w && w.fireMode !== 'melee' ? smoothstep(this.vm.adsT) : 0;

    // 抖动
    let shX = 0, shY = 0, shZ = 0;
    if (this.shake.time > 0) {
      this.shake.time = Math.max(0, this.shake.time - dt);
      const k = this.shake.time / this.shake.dur;
      const tt = this.worldTime * 1000;
      const a = this.shake.amp * k;
      shX = Math.sin(tt * 0.073 + this.shake.seed) * a;
      shY = Math.cos(tt * 0.061 + this.shake.seed * 1.7) * a * 0.8;
      shZ = Math.sin(tt * 0.053 + this.shake.seed * 2.3) * a * 0.9;
    }

    // 目标 FOV
    const slideK = smoothstep(clamp(p.slideK || 0, 0, 1));
    let targetFov = BASE_FOV;
    if (w && w.fireMode !== 'melee' && adsK > 0) targetFov = lerp(BASE_FOV, w.adsFov, adsK);
    if (this.sprinting) targetFov += 2.2 * (1 - adsK);
    targetFov += slideK * 4.5 * (1 - adsK);
    targetFov += this.camPunch;
    if (snap) {
      this.fovCurrent = targetFov;
    } else {
      this.fovCurrent = damp(this.fovCurrent, targetFov, 12, dt);
    }
    if (Math.abs(cam.fov - this.fovCurrent) > 0.01) {
      cam.fov = this.fovCurrent;
      cam.updateProjectionMatrix();
    }

    if (!p.alive) {
      // 阵亡镜头
      const k = easeOutCubic(clamp((this.matchElapsed - p.deathAt) / 0.65, 0, 1));
      const eye = lerp(EYE_STAND, 0.42, k);
      cam.position.set(p.pos.x + this.deathRoll * 0.35 * k, p.feetY + eye, p.pos.z);
      cam.rotation.set(p.pitch + 0.25 * k + shX, p.yaw + shY, this.deathRoll * 1.05 * k + shZ);
      return;
    }

    const ct = smoothstep(p.crouchT);
    const climbK = this.climbK || 0;
    const eyeH = lerp(lerp(EYE_STAND, EYE_CROUCH, ct), 0.84, slideK);
    // 移动步伐晃动
    if (p.grounded && this.speedNorm > 0.05 && slideK < 0.5) {
      p.bobPhase += dt * (this.sprinting ? 13.2 : 9.8) * (0.35 + this.speedNorm);
    }
    const bobAmp = p.grounded ? this.speedNorm * (1 - adsK * 0.72) * (1 - slideK) : 0;
    const bobY = Math.sin(p.bobPhase * 2) * 0.028 * bobAmp;
    const bobX = Math.cos(p.bobPhase) * 0.018 * bobAmp;
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const rightX = cy;
    const rightZ = -sy;
    // 横向倾斜 + 滑铲侧倾 + 攀爬晃动
    const strafeRoll = -this.moveInputX * 0.013 * (1 - adsK * 0.5) * clamp(this.speedNorm, 0, 1.1);
    const slideRoll = slideK * 0.055 * (1 - adsK * 0.95);
    const climbRoll = climbK * Math.sin((this.climbPhase || 0) * Math.PI * 4) * 0.06;
    cam.position.set(
      p.pos.x + rightX * bobX + shY * 0.16,
      p.feetY + eyeH + bobY + p.landDip + shX * 0.1 + climbK * 0.04,
      p.pos.z + rightZ * bobX + shX * 0.08
    );
    cam.rotation.set(
      p.pitch + this.recoilPitch + this.headPunch + shX + climbK * 0.1,
      p.yaw + this.recoilYaw + shY,
      strafeRoll + shZ + this.recoilYaw * 0.4 + slideRoll + climbRoll
    );
    cam.updateMatrixWorld();
  }

  // ================= 结算 =================
  // 对局结束时清理场景中的角色模型 / 靶标 / 投掷物 / 炸弹，避免结算画面残留上一局内容
  _clearSceneActors() {
    for (const b of this.bots) b.dispose();
    for (const t of this.targets) t.dispose();
    this._clearProjectiles();
    this._removeBombMesh();
  }

  _endMatch() {
    this.state = 'ended';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.vm.cancelInspect();
    this.vm.cancelReload();
    this.scoped = false;
    this.scoreboardOpen = false;
    this.mobileScoreOpen = false;
    this.ui.setScoreboardOpen(false, this);
    const res = this._buildResults();
    this._clearSceneActors();
    this.ui.showResults(res);
    this.audio.playStinger(res.cls === 'win');
  }

  endTraining() {
    if (this.modeId !== 'training' || (this.state !== 'playing' && this.state !== 'paused')) return;
    this.state = 'ended';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.vm.cancelInspect();
    this.vm.cancelReload();
    this.scoped = false;
    this.ui.hidePause();
    this.ui.setScoreboardOpen(false, this);
    const res = this._buildResults();
    this._clearSceneActors();
    this.ui.showResults(res);
    this.audio.playStinger(true);
  }

  _buildResults() {
    const pe = this.playerEntity;
    const acc = pe.shots ? Math.round((pe.hits / pe.shots) * 100) : 0;
    const kd = pe.deaths ? (pe.kills / pe.deaths).toFixed(2) : pe.kills.toFixed(2);
    const stats = [
      { label: '击杀', value: pe.kills, accent: true },
      { label: '死亡', value: pe.deaths },
      { label: '爆头', value: pe.headshots },
      { label: '命中率', value: `${acc}%` },
      { label: '最高连杀', value: pe.bestStreak || 0 },
      { label: 'K/D', value: kd },
    ];
    if (this.modeId === 'duel') {
      const rival = this.bots[0];
      const myK = pe.kills;
      const opK = rival ? rival.kills : 0;
      const target = this.duelTarget || MODES.duel.killTarget || 8;
      const win = myK > opK;
      const draw = myK === opK;
      const title = draw ? '平局' : win ? '胜利' : '战败';
      const cls = draw ? 'draw' : win ? 'win' : 'lose';
      const reached = myK >= target || opK >= target;
      const standings = [pe, rival].filter(Boolean).map((p) => ({
        name: p.isPlayer ? 'GHOST-01' : p.name,
        isPlayer: !!p.isPlayer,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        color: p.isPlayer ? '#ff9d3c' : p.color,
      }));
      standings.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.headshots - a.headshots);
      standings.forEach((p, i) => {
        p.rank = i + 1;
        p.kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2);
      });
      let note;
      if (draw) note = `<b>势均力敌的单挑。</b>双方战成 <b>${myK} : ${opK}</b>，下次再分高下。`;
      else if (win) note = `<b>单挑获胜！</b>你以 <b>${myK} : ${opK}</b> 击败精英佣兵${reached && myK >= target ? `，率先拿下 <b>${target}</b> 次击杀` : ''}。${pe.headshots > 0 ? `其中 <b>${pe.headshots}</b> 次爆头。` : '多瞄准头部可触发震屏与更高伤害。'}`;
      else note = `<b>惜败。</b>对手以 <b>${opK} : ${myK}</b> 赢下这场 1V1。利用掩体卡视野、控制交火距离，再挑战一次。`;
      return {
        type: 'ffa', title, cls, kicker: 'AFTER ACTION REPORT // 战后报告', modeChip: '一打一 · 1V1 DUEL',
        subtitle: `1V1 单挑结束 · 你 ${myK} : ${opK} 对手 · 先取 ${target} 杀获胜`,
        stats, standings, note,
      };
    }
    if (this.modeId === 'ffa') {
      const all = [pe, ...this.bots].map((p) => ({
        name: p.isPlayer ? 'GHOST-01' : p.name,
        isPlayer: !!p.isPlayer,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        color: p.isPlayer ? '#ff9d3c' : p.color,
      }));
      all.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.headshots - a.headshots);
      all.forEach((p, i) => {
        p.rank = i + 1;
        p.kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2);
      });
      const me = all.find((p) => p.isPlayer);
      const topKills = all[0].kills;
      const tieTop = all.filter((p) => p.kills === topKills).length > 1 && me.kills === topKills;
      const win = me.rank === 1;
      const title = win ? (tieTop ? '并列第一' : '胜利') : `第 ${me.rank} 名`;
      const cls = win ? 'win' : 'lose';
      let note;
      if (win) note = `<b>黑港由你统治。</b>你在 5 分钟内拿下 <b>${pe.kills}</b> 次击杀，位列全场第一。${pe.headshots > 0 ? `其中 <b>${pe.headshots}</b> 次爆头击杀堪称精准。` : '尝试瞄准头部，爆头会触发震屏与更高伤害。'}`;
      else note = `<b>差距就在下一局。</b>你以 <b>${pe.kills}</b> 次击杀排名第 <b>${me.rank}</b>，距离榜首还差 <b>${Math.max(0, topKills - pe.kills)}</b> 次击杀。利用集装箱区与中央平台卡视野，或在训练场打磨枪法后再战。`;
      return {
        type: 'ffa', title, cls, kicker: 'AFTER ACTION REPORT // 战后报告', modeChip: '大乱斗 · FREE-FOR-ALL',
        subtitle: `5 分钟大乱斗结束 · 你以 ${pe.kills} 次击杀获得第 ${me.rank} 名`,
        stats, standings: all, note,
      };
    }
    if (this.modeId === 'team') {
      const all = [pe, ...this.bots];
      const mapP = (p) => ({ name: p.isPlayer ? 'GHOST-01' : p.name, isPlayer: !!p.isPlayer, kills: p.kills, deaths: p.deaths, headshots: p.headshots });
      const alpha = all.filter((p) => p.team === 'alpha').map(mapP).sort((a, b) => b.kills - a.kills);
      const bravo = all.filter((p) => p.team === 'bravo').map(mapP).sort((a, b) => b.kills - a.kills);
      const a = this.teamScores.alpha;
      const b = this.teamScores.bravo;
      const win = a > b;
      const draw = a === b;
      const title = draw ? '平局' : win ? '胜利' : '战败';
      const cls = draw ? 'draw' : win ? 'win' : 'lose';
      const note = draw
        ? `<b>势均力敌。</b>双方战成 <b>${a} : ${b}</b>。你在本局贡献 <b>${pe.kills}</b> 次击杀与 <b>${pe.headshots}</b> 次爆头。`
        : win
          ? `<b>ALPHA 小队获胜！</b>团队以 <b>${a} : ${b}</b> 领先。你贡献了 <b>${pe.kills}</b> 次击杀，${pe.kills >= 8 ? '是队伍当之无愧的火力核心。' : '与队友的协同是取胜关键。'}`
          : `<b>BRAVO 略胜一筹。</b>团队以 <b>${a} : ${b}</b> 落后。你贡献了 <b>${pe.kills}</b> 次击杀，下一局多利用掩体与队友火力交叉。`;
      return {
        type: 'team', title, cls, kicker: 'AFTER ACTION REPORT // 战后报告', modeChip: '团队对抗 · TEAM DEATHMATCH',
        subtitle: `ALPHA ${a} : ${b} BRAVO · 5 分钟 3V3 团队对抗结束`,
        stats, alpha, bravo, alphaScore: a, bravoScore: b, note,
      };
    }
    if (this.modeId === 'attack') {
      const a = this.attack || { wins: { alpha: 0, bravo: 0 } };
      const all = [pe, ...this.bots];
      const mapP = (p) => ({ name: p.isPlayer ? 'GHOST-01' : p.name, isPlayer: !!p.isPlayer, kills: p.kills, deaths: p.deaths, headshots: p.headshots });
      const alpha = all.filter((p) => p.team === 'alpha').map(mapP).sort((x, y) => y.kills - x.kills);
      const bravo = all.filter((p) => p.team === 'bravo').map(mapP).sort((x, y) => y.kills - x.kills);
      const aw = a.wins.alpha;
      const bw = a.wins.bravo;
      const win = aw > bw;
      const title = win ? '胜利' : '战败';
      const cls = win ? 'win' : 'lose';
      const note = win
        ? `<b>进攻方拿下比赛！</b>你与队友以 <b>${aw} : ${bw}</b> 赢得攻防对决，贡献 <b>${pe.kills}</b> 次击杀与 <b>${pe.headshots}</b> 次爆头。`
        : `<b>防守方守住了小镇。</b>比分 <b>${aw} : ${bw}</b>。下一局试试用烟雾弹封锁视线、用闪光弹开路，再配合队友夹击包点。`;
      return {
        type: 'attack', title, cls, kicker: 'AFTER ACTION REPORT // 战后报告', modeChip: '攻防模式 · ATTACK / DEFEND',
        subtitle: `沙二小镇 · 进攻方 ${aw} : ${bw} 防守方 · 先赢 ${ATTACK_CONFIG.winsNeeded} 回合获胜`,
        stats: [
          { label: '回合胜场', value: aw, accent: true },
          { label: '击杀', value: pe.kills },
          { label: '死亡', value: pe.deaths },
          { label: '爆头', value: pe.headshots },
          { label: '命中率', value: `${acc}%` },
          { label: 'K/D', value: kd },
        ],
        alpha, bravo, alphaScore: aw, bravoScore: bw, note,
      };
    }
    // 训练报告
    const tr = this.training;
    const tAcc = tr.shots ? Math.round((tr.hits / tr.shots) * 100) : 0;
    let grade = 'C';
    if (tr.score >= 3600 && tAcc >= 55) grade = 'S';
    else if (tr.score >= 2200) grade = 'A';
    else if (tr.score >= 1100) grade = 'B';
    const gradeNote = grade === 'S' ? '枪法精准、节奏稳定，已具备黑港顶尖射手水准。' : grade === 'A' ? '命中与爆头兼顾，继续保持连击节奏可冲击 S 级。' : grade === 'B' ? '基础扎实，多练习移动靶与远距离靶位。' : '建议先使用步枪或手枪在 10M–19M 靶位练习压枪与爆头线。';
    let tip;
    if (tr.shots < 15) tip = '射击次数较少，建议多尝试不同距离的靶位，熟悉四把武器的后坐力与节奏。';
    else if (tAcc < 35) tip = '命中率偏低：可适当降低灵敏度，步枪采用短点射，开镜后瞄准靶心再开火。';
    else if (tr.headshots < Math.max(2, tr.hits * 0.2)) tip = '命中很稳，但爆头率还有提升空间：将准星预瞄在头部高度，利用手枪的高爆头倍率。';
    else tip = '命中率与爆头率都很出色！可以挑战远距离移动靶，或进入大乱斗检验实战成果。';
    return {
      type: 'training', title: '训练报告', cls: 'win', kicker: 'TRAINING REPORT // 训练报告', modeChip: '训练场 · FIRING RANGE',
      subtitle: `本次训练时长 ${formatTime(tr.elapsed)} · 总得分 ${tr.score}`,
      stats: [
        { label: '总得分', value: tr.score, accent: true },
        { label: '命中率', value: `${tAcc}%` },
        { label: '命中 / 射击', value: `${tr.hits}/${tr.shots}` },
        { label: '爆头次数', value: tr.headshots },
        { label: '最高连击', value: `×${tr.maxCombo}` },
        { label: '训练时长', value: formatTime(tr.elapsed) },
      ],
      grade, gradeNote,
      trainingNote: '<b>计分规则：</b>头部 100 分、躯干 50 分、腹部 30 分、四肢 15 分。2.4 秒内连续命中会累积连击倍率，最高 ×2.0。',
      note: `<b>教练点评：</b>${tip}`,
    };
  }

  // ================= 工具 =================
  projectPoint(point) {
    const cam = this.camera;
    cam.updateMatrixWorld();
    _v4.copy(point).project(cam);
    if (_v4.z > 1 || _v4.z < -1) return null;
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    let px = (_v4.x * 0.5 + 0.5) * w;
    let py = (-_v4.y * 0.5 + 0.5) * h;
    px = clamp(px, 30, w - 30);
    py = clamp(py, 40, h - 40);
    return { x: px, y: py };
  }

  render() {
    const renderer = this.renderer;
    renderer.clear();
    renderer.render(this.scene, this.camera);
    if (this.state === 'playing' && this.player.alive && !this.scoped) {
      this.vm.render(renderer);
    }
  }
}
