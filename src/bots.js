import * as THREE from 'three';
import { clamp, damp, dampAngle, angleDelta, randRange, randInt, smoothstep, easeOutCubic, TAU, lerp } from './utils.js';

// 机器人命中盒（局部坐标：+Z 为面朝方向，Y 向上）
export const HITBOX_DEFS = [
  { zone: 'head', x: 0, y: 1.68, z: 0.03, r: 0.185 },
  { zone: 'chest', x: 0, y: 1.34, z: 0.02, r: 0.275 },
  { zone: 'abdomen', x: 0, y: 1.06, z: 0.0, r: 0.235 },
  { zone: 'arms', x: -0.32, y: 1.36, z: 0.05, r: 0.115 },
  { zone: 'arms', x: 0.32, y: 1.36, z: 0.05, r: 0.115 },
  { zone: 'arms', x: -0.27, y: 1.23, z: 0.25, r: 0.105 },
  { zone: 'arms', x: 0.27, y: 1.23, z: 0.27, r: 0.105 },
  { zone: 'legs', x: -0.13, y: 0.62, z: 0.0, r: 0.155 },
  { zone: 'legs', x: 0.13, y: 0.62, z: 0.0, r: 0.155 },
  { zone: 'legs', x: -0.13, y: 0.27, z: 0.0, r: 0.135 },
  { zone: 'legs', x: 0.13, y: 0.27, z: 0.0, r: 0.135 },
];

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

const matCache = new Map();

function getMats(accent) {
  if (matCache.has(accent)) return matCache.get(accent);
  const std = (color, roughness = 0.82, metalness = 0.08, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const accentColor = new THREE.Color(accent);
  const mats = {
    cloth: std(0x232a34, 0.9, 0.02),
    cloth2: std(0x2c3440, 0.88, 0.04),
    armor: std(0x353e4a, 0.62, 0.32),
    vest: std(0x2a3039, 0.78, 0.14),
    pouch: std(0x3c4047, 0.82, 0.12),
    dark: std(0x15181d, 0.85, 0.1),
    boot: std(0x101216, 0.9, 0.06),
    skin: std(0xc99873, 0.78, 0.0),
    balaclava: std(0x1a1d23, 0.92, 0.0),
    accent: std(accentColor, 0.52, 0.25, { emissive: accentColor.clone().multiplyScalar(0.22), emissiveIntensity: 0.75 }),
    visor: std(accentColor, 0.2, 0.55, { emissive: accentColor.clone(), emissiveIntensity: 0.85 }),
    gun: std(0x1d2127, 0.48, 0.7),
    gunMetal: std(0x515861, 0.35, 0.82),
    lens: std(0xff3b2a, 0.2, 0.2, { emissive: 0xff2a18, emissiveIntensity: 1.8 }),
  };
  matCache.set(accent, mats);
  return mats;
}

// 复用基础几何体，降低内存占用
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 12, 9),
  helmet: new THREE.SphereGeometry(1, 14, 9, 0, TAU, 0, Math.PI * 0.64),
  thigh: new THREE.CapsuleGeometry(0.105, 0.3, 4, 8),
  shin: new THREE.CapsuleGeometry(0.085, 0.3, 4, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  cylLong: new THREE.CylinderGeometry(1, 1, 1, 10),
};

function addMesh(parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, cast = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  m.castShadow = cast;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function limbBetween(parent, ax, ay, az, bx, by, bz, radius, mat, cast = false) {
  const a = _v1.set(ax, ay, az);
  const b = _v2.set(bx, by, bz);
  const len = a.distanceTo(b);
  const mesh = new THREE.Mesh(GEO.cyl, mat);
  mesh.scale.set(radius, len, radius);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  _v3.copy(b).sub(a).normalize();
  mesh.quaternion.setFromUnitVectors(UP, _v3);
  mesh.castShadow = cast;
  parent.add(mesh);
  return mesh;
}

export class Bot {
  constructor({ id, profile, team, game, scene, x, z, yaw = 0, teamLabel = '' }) {
    this.isBot = true;
    this.isPlayer = false;
    this.id = id;
    this.profile = profile;
    this.name = profile.name;
    this.cn = profile.cn;
    this.color = profile.color;
    this.team = team; // 'alpha' | 'bravo' | 'ffa'
    this.teamLabel = teamLabel;
    this.game = game;
    this.scene = scene;

    this.radius = 0.42;
    this.height = 1.8;
    this.maxHp = 100;
    this.hp = 100;
    this.alive = true;
    this.spawnProtectUntil = 0;
    this.objectiveGoal = null;
    this.blindUntil = 0;
    this.holdPosition = false;
    this.respawnAt = 0;

    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = yaw;
    this.desiredYaw = yaw;
    this.aimPitch = 0;

    this.kills = 0;
    this.deaths = 0;
    this.headshots = 0;
    this.streak = 0;
    this.seed = Math.random() * 10;

    this.target = null;
    this.lastAttacker = null;
    this.lastHurtTime = -99;
    this.lastSeenPos = new THREE.Vector3(x, 0, z);
    this.lastSeenTime = -99;
    this.hasLOS = false;
    this.losTimer = Math.random() * 0.2;
    this.scanTimer = 0.1 + Math.random() * 0.3;
    this.repathTimer = 0;
    this.strafeTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.wanderGoal = null;
    this.wanderUntil = 0;
    this.navGoal = null;
    this.path = [];
    this.pathIndex = 0;
    this.reactionTimer = 0;
    this.burstLeft = 0;
    this.burstPause = 0.3 + Math.random() * 0.4;
    this.fireCooldown = 0.2;
    this.reloadUntil = 0;
    this.ammo = 30;
    this.walkPhase = Math.random() * TAU;
    this.moveAmount = 0;
    this.gunKick = 0;
    this.flinch = 0;
    this.deathT = 0;
    this.deathDir = 1;
    this.deathRoll = 0;
    this.stuckTimer = 0;
    this.lastCheckPos = new THREE.Vector3(x, 0, z);
    this.moving = false;
    this.npTimer = Math.random() * 0.15;
    this.npVisible = false;
    this.visibleToPlayer = false;

    this.isSmg = profile.weapon.includes('Viper') || profile.weapon.includes('MP9') || profile.weapon.includes('MAC');
    this.gunScaleZ = this.isSmg ? 0.82 : 1.0;
    this.muzzleLocal = new THREE.Vector3(0.17, 1.305, 0.40 + 0.80 * this.gunScaleZ);
    this.eyeLocalY = 1.56;

    this.mats = getMats(this.color);
    this._buildModel(scene);
    this._buildNameplate();
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }

  // ================= 模型 =================
  _buildModel(scene) {
    const M = this.mats;
    const root = new THREE.Group();
    root.name = `bot_${this.id}`;
    scene.add(root);
    const rig = new THREE.Group();
    root.add(rig);

    // 腿
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.135, 0.92, 0);
    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.135, 0.92, 0);
    for (const [leg, side] of [[this.leftLeg, -1], [this.rightLeg, 1]]) {
      addMesh(leg, GEO.thigh, M.cloth2, 0, -0.22, 0, 1, 1, 1, 0, 0, 0, true);
      addMesh(leg, GEO.box, M.armor, 0, -0.45, 0.065, 0.19, 0.17, 0.12, 0.15, 0, 0); // 护膝
      addMesh(leg, GEO.shin, M.cloth, 0, -0.66, 0, 1, 1, 1, 0, 0, 0, true);
      addMesh(leg, GEO.box, M.boot, 0, -0.865, 0.055, 0.19, 0.13, 0.33, 0, 0, 0, true); // 战术靴
      addMesh(leg, GEO.box, M.dark, 0, -0.52, 0.0, 0.2, 0.05, 0.22); // 绑带
      rig.add(leg);
    }

    // 骨盆与战术腰带
    addMesh(rig, GEO.box, M.cloth, 0, 0.93, 0, 0.37, 0.2, 0.25, 0, 0, 0, true);
    addMesh(rig, GEO.box, M.dark, 0, 1.0, 0, 0.4, 0.075, 0.285);
    addMesh(rig, GEO.box, M.pouch, 0.15, 0.985, 0.145, 0.11, 0.12, 0.08);
    addMesh(rig, GEO.box, M.pouch, -0.16, 0.985, -0.145, 0.1, 0.12, 0.07);
    addMesh(rig, GEO.box, M.accent, -0.16, 1.0, 0.15, 0.09, 0.05, 0.02);

    // 躯干与防弹背心
    addMesh(rig, GEO.box, M.cloth, 0, 1.22, 0, 0.42, 0.38, 0.26, 0, 0, 0, true);
    addMesh(rig, GEO.box, M.vest, 0, 1.3, 0, 0.5, 0.4, 0.33, 0, 0, 0, true);
    addMesh(rig, GEO.box, M.armor, 0, 1.36, 0.165, 0.3, 0.2, 0.035); // 胸甲板
    addMesh(rig, GEO.box, M.pouch, -0.155, 1.19, 0.175, 0.1, 0.14, 0.07);
    addMesh(rig, GEO.box, M.pouch, 0.0, 1.19, 0.18, 0.1, 0.14, 0.075);
    addMesh(rig, GEO.box, M.pouch, 0.155, 1.19, 0.175, 0.1, 0.14, 0.07);
    addMesh(rig, GEO.box, M.accent, -0.17, 1.4, 0.19, 0.09, 0.06, 0.02); // 队标
    addMesh(rig, GEO.box, M.accent, 0.15, 1.46, 0.12, 0.06, 0.025, 0.14);
    // 背包与天线
    addMesh(rig, GEO.box, M.dark, 0, 1.28, -0.215, 0.36, 0.42, 0.18, 0, 0, 0, true);
    addMesh(rig, GEO.box, M.pouch, 0, 1.22, -0.315, 0.24, 0.2, 0.06);
    addMesh(rig, GEO.cyl, M.gunMetal, 0.16, 1.62, -0.25, 0.012, 0.44, 0.012);
    addMesh(rig, GEO.box, M.accent, 0.16, 1.84, -0.25, 0.035, 0.035, 0.035);

    // 颈部与头部
    addMesh(rig, GEO.cyl, M.balaclava, 0, 1.54, 0.0, 0.075, 0.12, 0.075);
    const head = new THREE.Group();
    head.position.set(0, 1.66, 0.02);
    addMesh(head, GEO.sphere, M.balaclava, 0, 0, 0, 0.155, 0.17, 0.155, 0, 0, 0, true);
    addMesh(head, GEO.box, M.skin, 0, -0.045, 0.125, 0.135, 0.08, 0.065); // 下半脸
    // 护目镜
    addMesh(head, GEO.box, M.dark, 0, 0.03, 0.13, 0.255, 0.078, 0.06);
    addMesh(head, GEO.box, M.visor, -0.062, 0.03, 0.165, 0.08, 0.046, 0.018);
    addMesh(head, GEO.box, M.visor, 0.062, 0.03, 0.165, 0.08, 0.046, 0.018);
    // 头盔
    addMesh(head, GEO.helmet, M.armor, 0, 0.035, -0.008, 0.195, 0.19, 0.2, 0, 0, 0, true);
    addMesh(head, GEO.box, M.accent, 0, 0.2, -0.02, 0.055, 0.025, 0.3);
    addMesh(head, GEO.box, M.dark, 0, 0.14, 0.175, 0.085, 0.055, 0.045); // 夜视仪底座
    // 耳机
    addMesh(head, GEO.cyl, M.dark, -0.17, 0.0, 0.0, 0.062, 0.06, 0.062, 0, 0, Math.PI / 2);
    addMesh(head, GEO.cyl, M.dark, 0.17, 0.0, 0.0, 0.062, 0.06, 0.062, 0, 0, Math.PI / 2);
    rig.add(head);
    this.head = head;

    // 肩甲
    addMesh(rig, GEO.sphere, M.armor, -0.31, 1.43, 0.02, 0.13, 0.115, 0.145, 0, 0, 0, true);
    addMesh(rig, GEO.sphere, M.armor, 0.31, 1.43, 0.02, 0.13, 0.115, 0.145, 0, 0, 0, true);
    addMesh(rig, GEO.box, M.accent, -0.385, 1.43, 0.02, 0.035, 0.11, 0.14);

    // 手臂（连接肩部与持枪点）
    limbBetween(rig, 0.31, 1.41, 0.03, 0.35, 1.23, 0.2, 0.072, M.cloth, true);
    limbBetween(rig, 0.35, 1.23, 0.2, 0.22, 1.25, 0.39, 0.064, M.cloth);
    addMesh(rig, GEO.sphere, M.armor, 0.35, 1.23, 0.2, 0.078, 0.078, 0.078);
    addMesh(rig, GEO.sphere, M.dark, 0.22, 1.25, 0.4, 0.072, 0.072, 0.072);
    limbBetween(rig, -0.31, 1.41, 0.03, -0.28, 1.24, 0.22, 0.072, M.cloth, true);
    limbBetween(rig, -0.28, 1.24, 0.22, 0.06, 1.3, 0.57, 0.064, M.cloth);
    addMesh(rig, GEO.sphere, M.armor, -0.28, 1.24, 0.22, 0.078, 0.078, 0.078);
    addMesh(rig, GEO.sphere, M.dark, 0.06, 1.3, 0.58, 0.072, 0.072, 0.072);
    addMesh(rig, GEO.box, M.accent, -0.295, 1.33, 0.115, 0.08, 0.045, 0.13, -0.6, 0, 0); // 左臂队标

    // 武器
    const weaponRig = new THREE.Group();
    weaponRig.position.set(0.17, 1.27, 0.40);
    weaponRig.scale.set(1, 1, this.gunScaleZ);
    this.weaponRig = weaponRig;
    addMesh(weaponRig, GEO.box, M.gun, 0, 0.02, 0.12, 0.058, 0.085, 0.44, 0, 0, 0, true);
    addMesh(weaponRig, GEO.box, M.gun, 0, 0.03, 0.44, 0.052, 0.062, 0.26, 0, 0, 0, true);
    addMesh(weaponRig, GEO.box, M.accent, 0, 0.03, 0.45, 0.056, 0.022, 0.14);
    addMesh(weaponRig, GEO.cylLong, M.gunMetal, 0, 0.035, 0.6, 0.017, 0.34, 0.017, Math.PI / 2, 0, 0);
    addMesh(weaponRig, GEO.cylLong, M.gun, 0, 0.035, 0.76, this.isSmg ? 0.027 : 0.024, 0.12, this.isSmg ? 0.027 : 0.024, Math.PI / 2, 0, 0);
    addMesh(weaponRig, GEO.box, M.gun, 0, -0.005, -0.18, 0.048, 0.095, 0.21, 0, 0, 0, true);
    addMesh(weaponRig, GEO.box, M.gun, 0, -0.1, 0.13, 0.042, 0.17, 0.075, 0.28, 0, 0);
    addMesh(weaponRig, GEO.box, M.gun, 0, -0.075, -0.01, 0.045, 0.11, 0.06, -0.28, 0, 0);
    addMesh(weaponRig, GEO.box, M.gunMetal, 0, 0.085, 0.13, 0.05, 0.045, 0.12);
    addMesh(weaponRig, GEO.box, M.dark, 0, 0.115, 0.13, 0.058, 0.06, 0.035);
    addMesh(weaponRig, GEO.sphere, M.lens, 0, 0.118, 0.15, 0.012, 0.012, 0.012);
    rig.add(weaponRig);

    this.root = root;
    this.rig = rig;
  }

  _buildNameplate() {
    const el = document.createElement('div');
    el.className = 'nameplate';
    el.dataset.team = this.team === 'alpha' ? 'ally' : this.team === 'bravo' ? 'enemy' : 'ffa';
    el.style.setProperty('--np-accent', this.team === 'alpha' ? '#4fd8ff' : this.team === 'bravo' ? '#ff5f52' : '#ff8a4c');
    el.innerHTML = `<div class="np-top"><span class="np-dot"></span><span class="np-name">${this.name}</span><span class="np-hp">100</span></div><div class="np-bar"><i></i></div>`;
    this.nameplate = el;
    this.npName = el.querySelector('.np-hp');
    this.npBar = el.querySelector('.np-bar i');
    el.style.display = 'none';
    const container = document.getElementById('nameplates');
    if (container) container.appendChild(el);
  }

  dispose() {
    if (this.nameplate && this.nameplate.parentNode) this.nameplate.parentNode.removeChild(this.nameplate);
    // Three.js 场景对象使用 parent（而非 DOM 的 parentNode），否则模型会残留在场景中
    if (this.root && this.root.parent) this.root.parent.remove(this.root);
  }

  // ================= 实体接口 =================
  getAimPoint(out = new THREE.Vector3()) {
    return out.set(this.pos.x, 1.25, this.pos.z);
  }

  getEyePos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.eyeLocalY, this.pos.z);
  }

  getMuzzleWorld(out = new THREE.Vector3()) {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const lx = this.muzzleLocal.x;
    const lz = this.muzzleLocal.z;
    return out.set(this.pos.x + lx * c + lz * s, this.muzzleLocal.y, this.pos.z - lx * s + lz * c);
  }

  // ================= 受伤与死亡 =================
  takeDamage(amount, attacker, zone, weaponId, game) {
    if (!this.alive) return { hit: false, killed: false, blocked: true };
    if (game.time < this.spawnProtectUntil) return { hit: false, killed: false, blocked: true };
    const now = game.time;
    const dmg = Math.max(1, Math.round(amount));
    this.hp = Math.max(0, this.hp - dmg);
    this.flinch = 1;
    this.lastHurtTime = now;
    if (attacker && attacker !== this) {
      this.lastAttacker = attacker;
      this.lastSeenPos.set(attacker.pos.x, 0, attacker.pos.z);
      this.lastSeenTime = now;
      // 被偷袭时立刻转向攻击者
      if (!this.target || this.target !== attacker) {
        this.target = attacker;
        this.hasLOS = false;
        this.losTimer = 0;
        this.reactionTimer = Math.min(this.reactionTimer || 0.4, 0.24);
      }
    }
    if (this.hp <= 0) {
      this.die(attacker, zone, weaponId, game);
      return { hit: true, killed: true, blocked: false, damage: dmg };
    }
    return { hit: true, killed: false, blocked: false, damage: dmg };
  }

  die(attacker, zone, weaponId, game) {
    if (!this.alive) return;
    this.alive = false;
    this.deaths++;
    this.streak = 0;
    this.deathT = 0;
    this.respawnAt = game.time + game.mode.respawn;
    this.target = null;
    this.path = [];
    this.wanderGoal = null;
    this.navGoal = null;
    this.burstLeft = 0;
    // 倒地方向：中弹时朝远离攻击者的一侧倒下
    let dir = 1;
    if (attacker && attacker.pos) {
      const fx = Math.sin(this.yaw);
      const fz = Math.cos(this.yaw);
      const ax = attacker.pos.x - this.pos.x;
      const az = attacker.pos.z - this.pos.z;
      const dot = fx * ax + fz * az;
      dir = dot >= 0 ? 1 : -1; // 攻击者在正面 → 向后倒
    }
    this.deathDir = dir;
    this.deathRoll = randRange(-0.25, 0.25);
    this.npVisible = false;
    if (this.nameplate) this.nameplate.style.display = 'none';
    game.registerKill(attacker, this, weaponId, zone);
  }

  respawn(x, z, yaw, game) {
    this.alive = true;
    this.hp = this.maxHp;
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.desiredYaw = yaw;
    this.spawnProtectUntil = game.time + 1.5;
    this.respawnAt = 0;
    this.deathT = 0;
    this.rig.rotation.set(0, 0, 0);
    this.rig.position.set(0, 0, 0);
    this.root.visible = true;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.target = null;
    this.lastAttacker = null;
    this.hasLOS = false;
    this.losTimer = 0.05;
    this.scanTimer = 0.15 + Math.random() * 0.25;
    this.reactionTimer = 0.2;
    this.burstLeft = 0;
    this.burstPause = 0.35 + Math.random() * 0.3;
    this.fireCooldown = 0.25;
    this.ammo = 30;
    this.reloadUntil = 0;
    this.path = [];
    this.pathIndex = 0;
    this.navGoal = null;
    this.wanderGoal = null;
    this.wanderUntil = 0;
    this.repathTimer = 0;
    this.strafeTimer = 0;
    this.stuckTimer = 0;
    this.lastCheckPos.copy(this.pos);
    this.flinch = 0;
    this.gunKick = 0;
    this.moveAmount = 0;
    this.lastSeenTime = -99;
    this.blindUntil = 0;
    this.objectiveGoal = null;
    if (this.nameplate) this.nameplate.style.display = 'none';
  }

  // ================= AI 更新 =================
  update(dt, game) {
    if (!this.alive) {
      // 倒地动画
      if (this.deathT < 1) {
        this.deathT = Math.min(1, this.deathT + dt / 0.55);
        const k = easeOutCubic(this.deathT);
        this.rig.rotation.x = -1.5 * k * this.deathDir;
        this.rig.rotation.z = this.deathRoll * k;
        this.rig.position.y = 0.1 * k;
      }
      return;
    }

    const now = game.time;
    const profile = this.profile;
    this.flinch = damp(this.flinch, 0, 8, dt);
    this.gunKick = damp(this.gunKick, 0, 24, dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.burstPause = Math.max(0, this.burstPause - dt);
    this.repathTimer -= dt;
    this.scanTimer -= dt;
    this.losTimer -= dt;
    this.strafeTimer -= dt;

    // 目标选择
    if (this.scanTimer <= 0 || !this.target || !this.target.alive) {
      this.scanTimer = 0.26 + Math.random() * 0.14;
      this._pickTarget(game);
    }

    // 视线检测
    if (this.losTimer <= 0) {
      this.losTimer = 0.15 + Math.random() * 0.08;
      if (this.target && this.target.alive) {
        this.getEyePos(_v1);
        this.target.getAimPoint(_v2);
        const dist = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
        const blocked = game.world.lineBlocked(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z)
          || (game.smokeBlocks && game.smokeBlocks(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z));
        const was = this.hasLOS;
        this.hasLOS = !blocked && dist < 68;
        if (this.hasLOS) {
          this.lastSeenPos.set(this.target.pos.x, 0, this.target.pos.z);
          this.lastSeenTime = now;
          if (!was) {
            this.reactionTimer = Math.min(this.reactionTimer, profile.reaction * 0.75 + Math.random() * 0.15);
          }
        }
      } else {
        this.hasLOS = false;
      }
    }

    // 移动意图
    let vx = 0;
    let vz = 0;
    let speed = 0;
    let wantSprint = false;
    const target = this.target;
    const targetAlive = target && target.alive;

    if (targetAlive && this.hasLOS) {
      const dx = target.pos.x - this.pos.x;
      const dz = target.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const nx = dx / dist;
      const nz = dz / dist;
      this.desiredYaw = Math.atan2(dx, dz);
      this.lastSeenPos.set(target.pos.x, 0, target.pos.z);
      this.lastSeenTime = now;

      if (this.strafeTimer <= 0) {
        this.strafeTimer = randRange(0.7, 1.5);
        if (Math.random() < 0.62) this.strafeDir *= -1;
      }
      let forward = 0;
      let side = 0;
      const reloading = now < this.reloadUntil;
      if (reloading) {
        forward = -0.85;
        side = this.strafeDir * 0.55;
      } else {
        if (dist > profile.preferRange + 5) forward = 1;
        else if (dist < profile.preferRange - 6) forward = -1;
        else forward = Math.sin(now * 0.9 + this.seed) * 0.22;
        side = this.strafeDir * (0.75 + 0.25 * Math.sin(now * 1.3 + this.seed));
      }
      // 近距离绕圈，避免站桩
      if (dist < 7) side = this.strafeDir * 1.0;
      const rightX = nz;
      const rightZ = -nx;
      vx = nx * forward + rightX * side;
      vz = nz * forward + rightZ * side;
      const vl = Math.hypot(vx, vz);
      if (vl > 1e-4) {
        vx /= vl;
        vz /= vl;
      }
      speed = reloading ? 2.2 : 2.55;
      this.moving = true;
      this.path = [];
      this.navGoal = null;
    } else {
      // 无视线：攻防目标优先；否则寻路追击 / 搜索 / 游荡到掩体点
      let goal = null;
      if (this.objectiveGoal) {
        goal = this.objectiveGoal;
        if (targetAlive && now - this.lastSeenTime < 2.8) goal = this.lastSeenPos;
      } else if (targetAlive) {
        if (now - this.lastSeenTime < 7.5) goal = this.lastSeenPos;
        else goal = target.pos;
      } else {
        if (!this.wanderGoal || now > this.wanderUntil) {
          this.wanderGoal = this._pickWanderGoal(game);
          this.wanderUntil = now + randRange(5.0, 9.0);
          this.repathTimer = 0;
        }
        goal = this.wanderGoal;
      }
      if (goal) {
        const goalMoved = !this.navGoal || Math.hypot(this.navGoal.x - goal.x, this.navGoal.z - goal.z) > 4.0;
        if (this.repathTimer <= 0 || goalMoved) {
          this.repathTimer = randRange(1.1, 1.9);
          this.navGoal = { x: goal.x, z: goal.z };
          this.path = game.world.findPath(this.pos.x, this.pos.z, goal.x, goal.z);
          this.pathIndex = 0;
          if (this.path.length > 1 && Math.hypot(this.path[0].x - this.pos.x, this.path[0].z - this.pos.z) < 0.9) this.pathIndex = 1;
        }
        while (this.pathIndex < this.path.length && Math.hypot(this.path[this.pathIndex].x - this.pos.x, this.path[this.pathIndex].z - this.pos.z) < 0.9) {
          this.pathIndex++;
        }
        if (this.pathIndex < this.path.length) {
          const wp = this.path[this.pathIndex];
          const wx = wp.x - this.pos.x;
          const wz = wp.z - this.pos.z;
          const wl = Math.hypot(wx, wz) || 1;
          vx = wx / wl;
          vz = wz / wl;
          this.desiredYaw = Math.atan2(wx, wz);
          speed = 3.55;
          wantSprint = targetAlive && Math.hypot(target.pos.x - this.pos.x, target.pos.z - this.pos.z) > 26;
          this.moving = true;
        } else if (targetAlive && !this.objectiveGoal) {
          const dx = target.pos.x - this.pos.x;
          const dz = target.pos.z - this.pos.z;
          const dl = Math.hypot(dx, dz) || 1;
          if (dl > 1.2) {
            vx = dx / dl;
            vz = dz / dl;
            this.desiredYaw = Math.atan2(dx, dz);
            speed = 3.3;
            this.moving = true;
          } else {
            this.moving = false;
            this.desiredYaw = Math.atan2(dx, dz);
          }
        } else {
          // 到达伏击/巡逻点后警戒扫视
          this.moving = false;
          this.desiredYaw = this.seed + Math.sin(now * 0.55 + this.seed) * 1.25;
        }
      } else {
        this.moving = false;
        this.desiredYaw = this.yaw + Math.sin(now * 0.5 + this.seed) * 0.6;
      }
    }

    // 定点作业（如攻防模式拆弹）时原地不动
    if (this.holdPosition) {
      vx = 0;
      vz = 0;
      speed = 0;
      this.moving = false;
    }

    // 位移 + 碰撞
    let movedDist = 0;
    if (this.moving && speed > 0) {
      const sp = speed * (wantSprint ? 1.32 : 1.0);
      const dx = vx * sp * dt;
      const dz = vz * sp * dt;
      const beforeX = this.pos.x;
      const beforeZ = this.pos.z;
      let res = game.world.resolveBotCircle(this.pos.x + dx, this.pos.z + dz, this.radius);
      // 与其他 Bot / 玩家保持间距
      let sx = 0;
      let sz = 0;
      for (const other of game.bots) {
        if (other === this || !other.alive) continue;
        const ox = res.x - other.pos.x;
        const oz = res.z - other.pos.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < 1.15) {
          const push = (1.15 - od) * 0.5;
          sx += (ox / od) * push;
          sz += (oz / od) * push;
        }
      }
      const pe = game.playerEntity;
      if (pe && pe.alive) {
        const ox = res.x - pe.pos.x;
        const oz = res.z - pe.pos.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < 1.0) {
          sx += (ox / od) * (1.0 - od) * 0.6;
          sz += (oz / od) * (1.0 - od) * 0.6;
        }
      }
      if (sx || sz) res = game.world.resolveBotCircle(res.x + sx, res.z + sz, this.radius);
      this.pos.x = res.x;
      this.pos.z = res.z;
      movedDist = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ);
    }
    this.moveAmount = damp(this.moveAmount, movedDist > 0.002 ? 1 : 0, 10, dt);
    this.walkPhase += movedDist * 3.4;

    // 卡住检测
    this.stuckTimer += dt;
    if (this.stuckTimer > 0.9) {
      const moved = Math.hypot(this.pos.x - this.lastCheckPos.x, this.pos.z - this.lastCheckPos.z);
      if (this.moving && moved < 0.22) {
        this.strafeDir *= -1;
        this.repathTimer = 0;
        this.navGoal = null;
        this.wanderGoal = null;
        // 随机侧移一步
        const ang = Math.random() * TAU;
        const res = game.world.resolveBotCircle(this.pos.x + Math.cos(ang) * 1.1, this.pos.z + Math.sin(ang) * 1.1, this.radius);
        if (game.world.isFreeForBot(res.x, res.z, 0.42)) {
          this.pos.x = res.x;
          this.pos.z = res.z;
        }
      }
      this.stuckTimer = 0;
      this.lastCheckPos.copy(this.pos);
    }

    // 转向
    this.yaw = dampAngle(this.yaw, this.desiredYaw, 9, dt);

    // 射击（被闪光致盲时无法开火）
    if (targetAlive && this.hasLOS && now >= this.spawnProtectUntil && now >= this.blindUntil) {
      if (now < this.reloadUntil) {
        // 换弹中
      } else {
        if (this.reactionTimer > 0) this.reactionTimer -= dt;
        else {
          if (this.burstLeft <= 0 && this.burstPause <= 0) {
            this.burstLeft = randInt(profile.burst[0], profile.burst[1]);
          }
          if (this.burstLeft > 0 && this.fireCooldown <= 0 && this.burstPause <= 0) {
            this.fireCooldown = profile.interval * randRange(0.92, 1.12);
            this.burstLeft--;
            this.gunKick = 1;
            game.fireBotShot(this, target);
            if (this.burstLeft <= 0) {
              this.burstPause = randRange(0.42, 0.95) * (profile.aggression > 0.75 ? 0.78 : 1.1);
              this.ammo -= 4;
              if (this.ammo <= 0) {
                this.ammo = 30;
                this.reloadUntil = now + randRange(1.35, 1.75);
                this.burstPause = 1.6;
              }
            }
          }
        }
      }
    } else {
      this.burstLeft = 0;
    }

    // 视觉更新
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.yaw;
    this.root.visible = true;
    const walkSwing = Math.sin(this.walkPhase) * 0.58 * this.moveAmount;
    this.leftLeg.rotation.x = walkSwing;
    this.rightLeg.rotation.x = -walkSwing;
    const reloading = now < this.reloadUntil;
    this.rig.rotation.x = 0.055 * this.flinch - 0.045 * this.moveAmount * (wantSprint ? 1.6 : 1);
    this.rig.rotation.z = 0.025 * Math.sin(this.walkPhase) * this.moveAmount;
    this.rig.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.032 * this.moveAmount + Math.sin(now * 1.9 + this.seed) * 0.008;
    const lower = reloading ? 1 : 0;
    this.weaponRig.position.z = 0.40 - this.gunKick * 0.05;
    this.weaponRig.position.y = 1.27 - lower * 0.1 + Math.sin(this.walkPhase * 2) * 0.012 * this.moveAmount;
    this.weaponRig.rotation.x = -this.gunKick * 0.055 - lower * 0.62;
    this.head.rotation.x = clamp(-this.aimPitch, -0.4, 0.4);
  }

  _pickTarget(game) {
    const enemies = game.getEnemiesFor(this);
    const now = game.time;
    let best = null;
    let bestScore = -1e9;
    for (const e of enemies) {
      if (!e.alive) continue;
      if (now < e.spawnProtectUntil) continue;
      const dx = e.pos.x - this.pos.x;
      const dz = e.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 85) continue;
      let score = 62 - d * 0.85;
      if (e === this.target) score += 10;
      if (e === this.lastAttacker && now - this.lastHurtTime < 3.5) score += 24;
      if (e.hp < 45) score += 8;
      // 视线加权
      this.getEyePos(_v1);
      e.getAimPoint(_v2);
      if (!game.world.lineBlocked(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z) && !(game.smokeBlocks && game.smokeBlocks(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z))) score += 32;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (best !== this.target) {
      this.target = best;
      this.hasLOS = false;
      this.losTimer = 0;
      this.reactionTimer = this.profile.reaction + Math.random() * 0.22;
      this.burstLeft = 0;
      this.burstPause = 0.12 + Math.random() * 0.18;
      if (best) {
        this.lastSeenPos.set(best.pos.x, 0, best.pos.z);
        this.lastSeenTime = now;
      }
    }
  }

  _pickWanderGoal(game) {
    const now = game.time;
    const pts = game.world.coverPoints;
    let best = null;
    let bestScore = -1e9;
    const candidates = 14;
    for (let i = 0; i < candidates && pts.length; i++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      const dSelf = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      const dCenter = Math.hypot(p.x, p.z);
      let score = Math.random() * 10;
      if (dSelf > 5 && dSelf < 28) score += 14;
      else if (dSelf <= 5) score -= 8;
      else score -= dSelf * 0.35;
      // 偏好地图中圈与交战热点
      score += Math.max(0, 38 - dCenter) * 0.35;
      if (this.target) {
        const dt = Math.hypot(p.x - this.target.pos.x, p.z - this.target.pos.z);
        score += Math.max(0, 30 - dt) * 0.4;
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (!best) {
      return { x: randRange(-40, 40), z: randRange(-40, 40) };
    }
    return { x: best.x, z: best.z };
  }

  // ================= 名牌 =================
  updateNameplate(game, dt = 1 / 60) {
    const el = this.nameplate;
    if (!el) return;
    if (!this.alive) {
      if (this.npVisible) {
        this.npVisible = false;
        el.style.display = 'none';
      }
      return;
    }
    const cam = game.camera;
    _v1.set(this.pos.x, 2.06, this.pos.z);
    const camPos = cam.position;
    const dist = _v1.distanceTo(camPos);
    const maxDist = this.team === 'alpha' ? 72 : 62;
    if (dist > maxDist) {
      if (this.npVisible) {
        this.npVisible = false;
        el.style.display = 'none';
      }
      return;
    }
    // 是否在镜头前方
    cam.getWorldDirection(_v2);
    _v3.copy(_v1).sub(camPos);
    if (_v3.dot(_v2) < 0.3) {
      if (this.npVisible) {
        this.npVisible = false;
        el.style.display = 'none';
      }
      return;
    }
    // 遮挡检测（节流）
    this.npTimer -= dt;
    if (this.npTimer <= 0) {
      this.npTimer = 0.16 + Math.random() * 0.06;
      _v4.copy(camPos);
      _v4.y -= 0.15;
      this.visibleToPlayer = !game.world.lineBlocked(_v4.x, _v4.y, _v4.z, _v1.x, _v1.y - 0.15, _v1.z);
    }
    if (!this.visibleToPlayer) {
      if (this.npVisible) {
        this.npVisible = false;
        el.style.display = 'none';
      }
      return;
    }
    _v1.project(cam);
    if (_v1.x < -1.12 || _v1.x > 1.12 || _v1.y < -1.15 || _v1.y > 1.15 || _v1.z > 1) {
      if (this.npVisible) {
        this.npVisible = false;
        el.style.display = 'none';
      }
      return;
    }
    const w = game.renderer.domElement.clientWidth;
    const h = game.renderer.domElement.clientHeight;
    const px = (_v1.x * 0.5 + 0.5) * w;
    const py = (-_v1.y * 0.5 + 0.5) * h;
    if (!this.npVisible) {
      this.npVisible = true;
      el.style.display = 'flex';
    }
    el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
    el.style.opacity = String(clamp(1.15 - dist / 85, 0.4, 1));
    const pct = Math.max(0, this.hp / this.maxHp) * 100;
    this.npBar.style.width = `${pct}%`;
    this.npName.textContent = game.time < this.spawnProtectUntil ? '保护' : String(Math.ceil(this.hp));
    el.classList.toggle('protected', game.time < this.spawnProtectUntil);
    el.classList.toggle('ally', this.team === 'alpha');
  }
}
