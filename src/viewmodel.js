import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WEAPONS, WEAPON_BY_ID } from './config.js';
import { clamp, damp, smoothstep, easeInOut, TAU, lerp, randRange } from './utils.js';
import { makeMuzzleTexture } from './textures.js';

// sculta 设计坐标中的枪口位置 [designX, designZ]
const MUZZLE = {
  rifle: [0.665, 0.136],
  m4a1: [0.695, 0.136],
  m4a4: [0.622, 0.136],
  ak47: [0.688, 0.14],
  smg: [0.478, 0.134],
  mac10: [0.396, 0.155],
  mp9: [0.306, 0.145],
  pistol: [0.258, 0.112],
  usp: [0.328, 0.112],
  deagle: [0.282, 0.134],
  awp: [0.84, 0.178],
  g3sg1: [0.752, 0.15],
  ssg08: [0.71, 0.172],
  knife: [0.25, -0.01],
  dagger: [0.28, 0.0],
  butterfly: [0.24, -0.006],
  karambit: [0.21, -0.06],
  talon: [0.26, -0.07],
  katana: [0.8, 0.06],
};

const FLASH_SCALE = { rifle: 0.22, smg: 0.17, pistol: 0.16, sniper: 0.28, knife: 0.1 };

const GLASS_NAMES = new Set(['optic_lens', 'smg_lens', 'p9_lens']);
const RETICLE_NAMES = new Set(['reticle', 'smg_reticle', 'p9_reticle', 'p9_tritium']);

export class ViewModel {
  constructor(renderer, audio, callbacks = {}) {
    this.renderer = renderer;
    this.audio = audio;
    this.callbacks = callbacks;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.01, 12);
    this.scene.environment = this._makeEnvironment();
    this.scene.environmentIntensity = 0.55;

    // 灯光：暖色主光 + 冷色补光 + 橙色轮廓光
    const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x3a2c24, 0.55);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1dd, 2.4);
    key.position.set(1.4, 2.2, 1.8);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x7fa6ff, 0.85);
    fill.position.set(-2.2, 0.8, 1.0);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xff9a55, 1.5);
    rim.position.set(-1.0, 1.4, -2.0);
    this.scene.add(rim);

    this.gunRoot = new THREE.Group();
    this.scene.add(this.gunRoot);

    this.models = {};
    this.currentId = null;
    this.weapon = null;
    this.prevId = null;
    this.lastGunId = 'rifle';
    this.adsPos = new THREE.Vector3();
    this.sightLocal = new THREE.Vector3();
    this.muzzleLocal = new THREE.Vector3();
    this.magMesh = null;
    this.boltMesh = null;
    this.magOrig = new THREE.Vector3();
    this.magOrigRot = new THREE.Euler();

    // 状态
    this.time = 0;
    this.adsT = 0;
    this.sprintT = 0;
    this.airT = 0;
    this.bobPhase = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.recoilZ = 0;
    this.recoilRotX = 0;
    this.recoilYaw = 0;
    this.recoilRoll = 0;
    this.recoilSide = 0;
    this.boltKick = 0;
    this.landOffset = 0;
    this.landVel = 0;
    this.flashTime = 0;
    this.flashScale = 0.2;
    this.switching = null;
    this.reload = null;
    this.inspecting = null;
    this.kickPunch = 0;
    this.swingT = -1;
    this.boltCycle = 0;
    this.boltCycleDur = 0.6;
    this.boltPull = 0;
    this.throwT = 0;

    // 枪口焰
    this.flashMat = new THREE.SpriteMaterial({
      map: makeMuzzleTexture(), color: 0xffd9a0, transparent: true, opacity: 0,
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.flashSprite = new THREE.Sprite(this.flashMat);
    this.flashSprite.visible = false;
    this.flashSprite.renderOrder = 20;
    this.gunRoot.add(this.flashSprite);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 2.6, 2);
    this.gunRoot.add(this.flashLight);
  }

  _makeEnvironment() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      return env;
    } catch (e) {
      return null;
    }
  }

  async load(baseUrl) {
    const loader = new GLTFLoader();
    const entries = await Promise.all(WEAPONS.map(async (w) => {
      const gltf = await loader.loadAsync(`${baseUrl}assets/models/${w.model}.glb`);
      return [w.id, gltf.scene];
    }));
    for (const [id, raw] of entries) {
      this._buildModel(WEAPON_BY_ID[id], raw);
    }
  }

  _buildModel(w, raw) {
    raw.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(raw);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    // 局内枪械整体缩小 20%，减少对视野的遮挡（瞄具与枪口锚点随缩放同步换算）
    const scale = (w.modelLength / size.x) * 0.8;

    // 替换玻璃与发光材质，保证瞄具清晰、避免透射通道开销
    raw.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.castShadow = false;
      o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const next = mats.map((m) => {
        if (!m) return m;
        if (GLASS_NAMES.has(m.name)) {
          return new THREE.MeshBasicMaterial({ color: 0x8ad6ee, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        }
        if (RETICLE_NAMES.has(m.name)) {
          m.emissiveIntensity = 3.2;
          m.toneMapped = false;
          return m;
        }
        if (m.name && m.name.includes('light_lens')) {
          m.emissiveIntensity = 2.0;
          m.roughness = 0.15;
          return m;
        }
        if (m.name && (m.name.includes('handle') || m.name.includes('grip'))) {
          m.roughness = Math.max(m.roughness ?? 0.7, 0.72);
        }
        return m;
      });
      o.material = Array.isArray(o.material) ? next : next[0];
    });

    const norm = new THREE.Group();
    raw.position.set(-center.x, -center.y, -center.z);
    norm.add(raw);
    norm.rotation.y = Math.PI / 2;
    norm.scale.setScalar(scale);
    norm.visible = false;
    this.gunRoot.add(norm);

    const designToLocal = (dx, dy, dz) => new THREE.Vector3(
      scale * (dy - center.z),
      scale * (dz - center.y),
      -scale * (dx - center.x)
    );
    const sightLocal = designToLocal(w.sightX, 0, w.sightZ);
    const mz = MUZZLE[w.id] || [w.sightX, w.sightZ];
    const muzzleLocal = designToLocal(mz[0], 0, mz[1]);
    const adsPos = w.fireMode === 'melee'
      ? new THREE.Vector3().fromArray(w.hipPos)
      : new THREE.Vector3(0, 0, -w.adsDist).sub(sightLocal);

    const magMesh = norm.getObjectByName('magazine') || null;
    const boltName = w.category === 'pistol' ? 'slide' : 'bolt';
    const boltMesh = norm.getObjectByName(boltName) || null;

    this.models[w.id] = {
      norm, raw, scale, center, sightLocal, muzzleLocal, adsPos,
      magMesh, boltMesh,
      magOrig: magMesh ? magMesh.position.clone() : new THREE.Vector3(),
      magOrigRot: magMesh ? magMesh.rotation.clone() : new THREE.Euler(),
      boltOrig: boltMesh ? boltMesh.position.clone() : new THREE.Vector3(),
    };
  }

  _resetWeaponMeshes() {
    for (const id of Object.keys(this.models)) {
      const m = this.models[id];
      if (m.magMesh) {
        m.magMesh.position.copy(m.magOrig);
        m.magMesh.rotation.copy(m.magOrigRot);
      }
      if (m.boltMesh) {
        m.boltMesh.position.copy(m.boltOrig);
        m.boltMesh.rotation.set(0, 0, 0);
      }
    }
  }

  _showModel(id) {
    for (const k of Object.keys(this.models)) {
      this.models[k].norm.visible = k === id;
    }
    const m = this.models[id];
    const w = WEAPON_BY_ID[id];
    this.currentId = id;
    this.weapon = w;
    this.magMesh = m.magMesh;
    this.boltMesh = m.boltMesh;
    this.boltOrig = m.boltOrig;
    this.magOrig = m.magOrig;
    this.magOrigRot = m.magOrigRot;
    this.sightLocal.copy(m.sightLocal);
    this.muzzleLocal.copy(m.muzzleLocal);
    this.adsPos.copy(m.adsPos);
    this.flashSprite.position.copy(this.muzzleLocal);
    this.flashSprite.position.z -= 0.06;
    this.flashLight.position.copy(this.muzzleLocal);
    this.flashLight.position.z -= 0.05;
    this.flashScale = FLASH_SCALE[w.category] || 0.18;
    this.boltKick = 0;
    this.boltCycle = 0;
    this.boltPull = 0;
    if (this.boltMesh) {
      this.boltMesh.position.copy(this.boltOrig);
      this.boltMesh.rotation.set(0, 0, 0);
    }
  }

  equip(id, { instant = true } = {}) {
    if (!this.models[id]) return;
    if (this.currentId && this.currentId !== id) {
      this.prevId = this.currentId;
      if (this.currentId !== 'knife') this.lastGunId = this.currentId;
    }
    this._resetWeaponMeshes();
    this._showModel(id);
    this.switching = null;
    this.reload = null;
    if (this.inspecting) {
      this.inspecting = null;
      this.callbacks.onInspectChange?.(false, this.weapon);
    }
    this.adsT = 0;
    this.sprintT = 0;
    this.airT = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.recoilZ = 0;
    this.recoilRotX = 0;
    this.recoilYaw = 0;
    this.recoilRoll = 0;
    this.recoilSide = 0;
    this.landOffset = 0;
    this.landVel = 0;
    this.flashTime = 0;
    this.swingT = -1;
    this.boltCycle = 0;
    this.boltPull = 0;
    this.throwT = 0;
    this.flashSprite.visible = false;
    this.flashLight.intensity = 0;
    this._applyPose(new THREE.Vector3().fromArray(this.weapon.hipPos), new THREE.Euler().fromArray(this.weapon.hipRot));
  }

  get reloadProgress() {
    return this.reload ? clamp(this.reload.t / this.reload.dur, 0, 1) : 0;
  }

  get isBusy() {
    return !!(this.switching || this.reload || this.inspecting);
  }

  get isSwitching() {
    return !!this.switching;
  }

  get isReloading() {
    return !!this.reload;
  }

  get isInspecting() {
    return !!this.inspecting;
  }

  addLook(dx, dy) {
    this.swayX = clamp(this.swayX - dx * 0.00048, -0.05, 0.05);
    this.swayY = clamp(this.swayY + dy * 0.00038, -0.04, 0.04);
  }

  onFire(weapon) {
    const w = weapon || this.weapon;
    if (!w) return;
    this.recoilZ += w.kickBack;
    this.recoilRotX += w.kickRot;
    this.recoilYaw += randRange(-w.recoilYaw, w.recoilYaw) * 1.6;
    this.recoilRoll += randRange(-w.kickRoll, w.kickRoll) * 1.4;
    this.recoilSide += randRange(-0.012, 0.012);
    this.boltKick = 1;
    if (w.fireMode === 'bolt') {
      // 栓动步枪：拉栓退壳再推回（时长与射击间隔匹配）
      this.boltCycleDur = clamp((60 / w.rpm) * 0.72, 0.45, 1.05);
      this.boltCycle = this.boltCycleDur;
    }
    if (w.fireMode !== 'melee') {
      this.flashTime = 0.052;
      this.flashSprite.material.rotation = Math.random() * TAU;
      const sc = this.flashScale * randRange(0.82, 1.22);
      this.flashSprite.scale.set(sc, sc, 1);
      this.flashSprite.visible = true;
      this.flashMat.opacity = 1;
      this.flashLight.intensity = 5.2;
    }
  }

  onKnifeSwing() {
    this.kickPunch = 1;
    this.swingT = 0;
    this.recoilRotX += 0.02;
  }

  onThrow() {
    this.throwT = 1;
  }

  triggerLand(strength = 1) {
    this.landVel -= 0.65 * strength;
  }

  startReload() {
    const w = this.weapon;
    if (!w || w.fireMode === 'melee') return false;
    if (this.switching || this.reload || this.inspecting) return false;
    this.reload = { t: 0, dur: w.reloadTime, out: false, in: false, rack: false };
    return true;
  }

  cancelReload() {
    if (!this.reload) return;
    this.reload = null;
    this._resetWeaponMeshes();
  }

  startInspect() {
    if (!this.weapon || this.switching || this.reload || this.inspecting) return false;
    this.inspecting = { t: 0, dur: this.weapon.id === 'knife' ? 2.05 : 2.65 };
    this.audio?.playInspect();
    this.callbacks.onInspectChange?.(true, this.weapon);
    return true;
  }

  cancelInspect() {
    if (!this.inspecting) return;
    this.inspecting = null;
    this.callbacks.onInspectChange?.(false, this.weapon);
  }

  switchTo(id, { dur = 0.46 } = {}) {
    if (!this.models[id] || this.switching || id === this.currentId) return false;
    if (this.reload) this.cancelReload();
    if (this.inspecting) this.cancelInspect();
    this.switching = { target: id, from: this.currentId, t: 0, dur, swapped: false };
    this.audio?.playSwitch();
    return true;
  }

  _applyPose(pos, rot) {
    this.gunRoot.position.copy(pos);
    this.gunRoot.rotation.set(rot.x, rot.y, rot.z);
  }

  update(dt, ctx = {}) {
    this.time += dt;
    const w = this.weapon;
    if (!w) return;
    const pos = new THREE.Vector3().fromArray(w.hipPos);
    const rot = new THREE.Euler().fromArray(w.hipRot);

    const canAds = ctx.ads && !this.switching && !this.reload && !this.inspecting && w.fireMode !== 'melee';
    this.adsT = damp(this.adsT, canAds ? 1 : 0, canAds ? 14 : 11, dt);
    const adsK = smoothstep(this.adsT);

    const wantSprint = ctx.sprinting && !canAds && !this.switching && !this.reload && !this.inspecting;
    this.sprintT = damp(this.sprintT, wantSprint ? 1 : 0, 9, dt);
    const sprintK = smoothstep(this.sprintT);

    const speed = clamp(ctx.speedNorm ?? 0, 0, 1.2);
    this.bobPhase += dt * (ctx.sprinting ? 13.2 : 9.6) * (0.25 + speed);
    const busyPose = this.switching || this.reload || this.inspecting ? 1 : 0;
    const bobScale = speed * (1 - adsK * 0.72) * (1 - busyPose);
    const bobX = Math.sin(this.bobPhase) * 0.014 * bobScale;
    const bobY = (Math.cos(this.bobPhase * 2) * 0.5 - 0.5) * 0.013 * bobScale;

    // ADS 插值
    pos.lerp(this.adsPos, adsK);
    rot.x *= 1 - adsK;
    rot.y *= 1 - adsK;
    rot.z *= 1 - adsK;

    // 移动晃动
    pos.x += bobX;
    pos.y += bobY;
    rot.z += Math.sin(this.bobPhase) * 0.014 * bobScale;
    rot.x += Math.cos(this.bobPhase * 2) * 0.006 * bobScale;

    // 呼吸
    const idle = 1 - adsK * 0.65;
    pos.x += Math.sin(this.time * 1.15) * 0.0022 * idle;
    pos.y += Math.sin(this.time * 2.1) * 0.0028 * idle;
    rot.z += Math.sin(this.time * 0.9) * 0.004 * idle;

    // 视角惯性
    this.swayX = damp(this.swayX, 0, 9, dt);
    this.swayY = damp(this.swayY, 0, 9, dt);
    const swayMul = (1 - adsK * 0.6) * (1 - busyPose * 0.5);
    pos.x += this.swayX * 0.58 * swayMul;
    pos.y += this.swayY * 0.48 * swayMul;
    rot.y += this.swayX * 1.7 * swayMul;
    rot.x += this.swayY * 1.6 * swayMul;
    rot.z += -this.swayX * 1.3 * swayMul;

    // 落地弹簧
    this.landVel += (-this.landOffset * 120 - this.landVel * 15) * dt;
    this.landOffset += this.landVel * dt;
    pos.y += this.landOffset;
    rot.x += this.landOffset * 1.4;

    // 滞空
    this.airT = damp(this.airT, ctx.grounded ? 0 : 1, 8, dt);
    pos.y += this.airT * 0.014;
    rot.x -= this.airT * 0.035;

    // 冲刺姿态
    if (sprintK > 0.001) {
      pos.x -= 0.05 * sprintK;
      pos.y -= 0.078 * sprintK;
      pos.z += 0.02 * sprintK;
      rot.x -= 0.27 * sprintK;
      rot.y += 0.62 * sprintK;
      rot.z += 0.22 * sprintK;
    }

    // 滑铲姿态：枪身压低并侧倾；滑铲开镜时基本收起，保持瞄具居中
    const slideK = smoothstep(clamp(ctx.slide || 0, 0, 1)) * (1 - adsK * 0.97);
    if (slideK > 0.001) {
      pos.x -= 0.06 * slideK;
      pos.y -= 0.085 * slideK;
      pos.z += 0.03 * slideK;
      rot.x -= 0.16 * slideK;
      rot.y += 0.12 * slideK;
      rot.z += 0.42 * slideK;
    }

    // 攀爬姿态：双手交替上拉（两段式起伏）
    const climbK = clamp(ctx.climb || 0, 0, 1);
    if (climbK > 0.001) {
      const ph = (ctx.climbPhase || 0) * TAU * 2;
      pos.x -= 0.1 * climbK;
      pos.y -= 0.14 * climbK - Math.sin(ph) * 0.03 * climbK;
      pos.z += 0.05 * climbK;
      rot.x -= 0.46 * climbK + Math.sin(ph) * 0.1 * climbK;
      rot.y -= 0.24 * climbK;
      rot.z += 0.56 * climbK + Math.cos(ph) * 0.08 * climbK;
    }

    // 投掷动作：短促下压甩出
    if (this.throwT > 0) {
      this.throwT = Math.max(0, this.throwT - dt / 0.32);
      const tk = Math.sin(clamp(this.throwT, 0, 1) * Math.PI);
      pos.x -= 0.06 * tk;
      pos.y -= 0.16 * tk;
      pos.z += 0.05 * tk;
      rot.x -= 0.32 * tk;
      rot.z += 0.3 * tk;
    }

    // 后坐力恢复
    this.recoilZ = damp(this.recoilZ, 0, 19, dt);
    this.recoilRotX = damp(this.recoilRotX, 0, 18, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 16, dt);
    this.recoilRoll = damp(this.recoilRoll, 0, 16, dt);
    this.recoilSide = damp(this.recoilSide, 0, 20, dt);
    pos.z += this.recoilZ;
    pos.x += this.recoilSide;
    pos.y += this.recoilZ * 0.12;
    rot.x += this.recoilRotX;
    rot.y += this.recoilYaw;
    rot.z += this.recoilRoll;

    // 近战挥砍动画
    if (w.fireMode === 'melee' && this.swingT >= 0) {
      this.swingT += dt / 0.36;
      const sp = clamp(this.swingT, 0, 1);
      let xOff = 0, yOff = 0, rY = 0, rZ = 0, rX = 0;
      if (sp < 0.22) {
        const k = smoothstep(sp / 0.22);
        xOff = 0.1 * k; yOff = 0.045 * k; rY = -0.4 * k; rZ = -0.4 * k; rX = 0.16 * k;
      } else if (sp < 0.62) {
        const k = smoothstep((sp - 0.22) / 0.4);
        xOff = lerp(0.1, -0.36, k); yOff = lerp(0.045, -0.06, k);
        rY = lerp(-0.4, 1.15, k); rZ = lerp(-0.4, 1.0, k); rX = lerp(0.16, -0.28, k);
      } else {
        const k = smoothstep((sp - 0.62) / 0.38);
        xOff = lerp(-0.36, 0, k); yOff = lerp(-0.06, 0, k);
        rY = lerp(1.15, 0, k); rZ = lerp(1.0, 0, k); rX = lerp(-0.28, 0, k);
      }
      pos.x += xOff; pos.y += yOff;
      pos.z -= 0.1 * Math.sin(Math.PI * sp);
      rot.y += rY; rot.z += rZ; rot.x += rX;
      if (sp >= 1) this.swingT = -1;
    }

    // 切枪动画
    if (this.switching) {
      const sw = this.switching;
      sw.t += dt;
      const t = clamp(sw.t / sw.dur, 0, 1);
      const lower = t < 0.5 ? smoothstep(t / 0.5) : smoothstep((1 - t) / 0.5);
      pos.y -= 0.26 * lower;
      pos.x -= 0.05 * lower;
      pos.z += 0.05 * lower;
      rot.x -= 0.62 * lower;
      rot.z += 0.36 * lower;
      rot.y += 0.28 * lower;
      if (!sw.swapped && t >= 0.5) {
        sw.swapped = true;
        this._showModel(sw.target);
        this.prevId = sw.from;
        if (sw.target !== 'knife') this.lastGunId = sw.target;
        this.callbacks.onSwitched?.(sw.target);
      }
      if (t >= 1) {
        this.switching = null;
      }
    }

    // 换弹动画
    if (this.reload) {
      const r = this.reload;
      r.t += dt;
      const t = clamp(r.t / r.dur, 0, 1);
      const kIn = smoothstep(clamp(t / 0.16, 0, 1));
      const kOut = smoothstep(clamp((1 - t) / 0.16, 0, 1));
      const k = Math.min(kIn, kOut);
      pos.x -= 0.055 * k;
      pos.y -= 0.082 * k;
      pos.z += 0.012 * k;
      rot.x += 0.14 * k;
      rot.y -= 0.3 * k;
      rot.z += 0.62 * k;
      if (t > 0.2 && t < 0.82) {
        pos.y += Math.sin(t * Math.PI * 7) * 0.004 * k;
        rot.x += Math.sin(t * Math.PI * 7) * 0.02 * k;
      }
      let drop = 0;
      if (t > 0.22 && t < 0.44) drop = smoothstep((t - 0.22) / 0.22);
      else if (t >= 0.44 && t < 0.64) drop = 1;
      else if (t >= 0.64 && t < 0.82) drop = 1 - smoothstep((t - 0.64) / 0.18);
      if (this.magMesh) {
        this.magMesh.position.copy(this.magOrig);
        this.magMesh.position.y -= 0.3 * drop;
        this.magMesh.position.z += 0.045 * drop;
        this.magMesh.rotation.x = 0.38 * drop;
      }
      if (!r.out && t >= 0.25) {
        r.out = true;
        this.audio?.playReload('out');
      }
      if (!r.in && t >= 0.64) {
        r.in = true;
        this.audio?.playReload('in');
      }
      if (!r.rack && t >= 0.84) {
        r.rack = true;
        this.audio?.playReload('rack');
      }
      if (t >= 1) {
        if (this.magMesh) {
          this.magMesh.position.copy(this.magOrig);
          this.magMesh.rotation.copy(this.magOrigRot);
        }
        const id = this.currentId;
        this.reload = null;
        this.callbacks.onReloadComplete?.(id);
      }
    }

    // 检视动画
    if (this.inspecting) {
      const ins = this.inspecting;
      ins.t += dt;
      const t = clamp(ins.t / ins.dur, 0, 1);
      const env = smoothstep(clamp(t / 0.15, 0, 1)) * smoothstep(clamp((1 - t) / 0.17, 0, 1));
      const p = clamp((t - 0.1) / 0.8, 0, 1);
      if (w.id === 'knife') {
        pos.x -= 0.18 * env;
        pos.y += 0.085 * env;
        pos.z += 0.055 * env;
        rot.y += TAU * easeInOut(p) * env + 0.22 * Math.sin(Math.PI * p) * env;
        rot.x += 0.32 * Math.sin(Math.PI * p) * env;
        rot.z += 0.5 * Math.sin(Math.PI * p) * env;
      } else {
        pos.x -= 0.105 * env;
        pos.y += 0.078 * env;
        pos.z -= 0.07 * env;
        rot.y += 0.95 * Math.sin(TAU * p) * env;
        rot.z += -0.52 * Math.sin(Math.PI * p) * env + 0.24 * Math.sin(TAU * p) * env;
        rot.x += 0.23 * Math.sin(Math.PI * p) * env + 0.1 * Math.sin(TAU * p) * env;
      }
      if (t >= 1) {
        this.inspecting = null;
        this.callbacks.onInspectChange?.(false, w);
      }
    }

    this._applyPose(pos, rot);

    // 枪机/套筒后坐
    this.boltKick = damp(this.boltKick, 0, 26, dt);
    if (this.boltCycle > 0) {
      this.boltCycle = Math.max(0, this.boltCycle - dt);
      const bt = 1 - this.boltCycle / this.boltCycleDur;
      if (bt < 0.3) this.boltPull = smoothstep(bt / 0.3);
      else if (bt < 0.46) this.boltPull = 1;
      else this.boltPull = 1 - smoothstep((bt - 0.46) / 0.54);
    } else {
      this.boltPull = 0;
    }
    if (this.boltMesh) {
      this.boltMesh.position.copy(this.boltOrig);
      if (w.category === 'pistol') this.boltMesh.position.z += this.boltKick * 0.022;
      else if (w.fireMode === 'bolt') {
        this.boltMesh.position.z += this.boltPull * 0.062;
        this.boltMesh.rotation.x = -this.boltPull * 0.5;
      } else this.boltMesh.position.z += this.boltKick * 0.012;
    }

    // 枪口焰衰减
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      const k = Math.max(0, this.flashTime / 0.052);
      this.flashMat.opacity = k;
      this.flashLight.intensity = 5.2 * k;
      this.flashSprite.visible = k > 0.02;
      this.flashSprite.scale.setScalar(this.flashScale * (0.8 + 0.5 * (1 - k)));
      if (this.flashTime <= 0) {
        this.flashSprite.visible = false;
        this.flashLight.intensity = 0;
      }
    }
    this.kickPunch = damp(this.kickPunch, 0, 12, dt);
  }

  render(renderer, dt) {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
