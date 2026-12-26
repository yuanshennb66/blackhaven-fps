import * as THREE from 'three';
import { makeLabelTexture, makeGlowTexture } from './textures.js';
import { clamp, smoothstep } from './utils.js';

// 训练场靶标命中盒（局部坐标）
const TARGET_HITBOXES = [
  { zone: 'head', x: 0, y: 1.72, z: 0, r: 0.215 },
  { zone: 'chest', x: 0, y: 1.32, z: 0, r: 0.285 },
  { zone: 'abdomen', x: 0, y: 0.95, z: 0, r: 0.25 },
  { zone: 'arms', x: -0.38, y: 1.28, z: 0, r: 0.16 },
  { zone: 'arms', x: 0.38, y: 1.28, z: 0, r: 0.16 },
  { zone: 'legs', x: -0.15, y: 0.5, z: 0, r: 0.2 },
  { zone: 'legs', x: 0.15, y: 0.5, z: 0, r: 0.2 },
];

export class TrainingTarget {
  constructor(scene, def) {
    this.id = def.id;
    this.def = def;
    this.kind = def.kind;
    this.baseX = def.x;
    this.z = def.z;
    this.x = def.x;
    this.range = def.range || 0;
    this.speed = def.speed || 0;
    this.phase = def.phase || 0;
    this.state = 'up'; // up | down | rising
    this.timer = 0;
    this.downDuration = 0.82;
    this.hittable = true;
    this.pulse = 0;
    this.hitZones = [];

    this.group = new THREE.Group();
    this.group.position.set(def.x, 0, def.z);
    scene.add(this.group);

    const matDark = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.6, metalness: 0.5 });
    const matPost = new THREE.MeshStandardMaterial({ color: 0x3c434c, roughness: 0.5, metalness: 0.7 });
    const matHead = new THREE.MeshStandardMaterial({ color: 0xffc04a, roughness: 0.65, metalness: 0.05, emissive: 0x6b3c00, emissiveIntensity: 0.35 });
    const matChest = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.7, metalness: 0.05 });
    const matAbdomen = new THREE.MeshStandardMaterial({ color: 0xd2b48a, roughness: 0.7, metalness: 0.05 });
    const matArms = new THREE.MeshStandardMaterial({ color: 0x7d94ad, roughness: 0.7, metalness: 0.08 });
    const matLegs = new THREE.MeshStandardMaterial({ color: 0x63748a, roughness: 0.7, metalness: 0.08 });
    const matRed = new THREE.MeshStandardMaterial({ color: 0xd6432e, roughness: 0.6, metalness: 0.05, emissive: 0x4a0d05, emissiveIntensity: 0.4 });
    this.zoneMats = [matHead, matChest, matAbdomen, matArms, matLegs, matRed];

    // 轨道与底座
    if (this.kind === 'moving') {
      const railLen = this.range * 2 + 2.2;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.08, 0.42), matPost);
      rail.position.set(def.x, 0.04, def.z);
      rail.receiveShadow = true;
      scene.add(rail);
      this.rail = rail;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.02, 0.12), new THREE.MeshStandardMaterial({ color: 0xffb23c, roughness: 0.7 }));
      strip.position.set(def.x, 0.09, def.z);
      scene.add(strip);
      this.railStrip = strip;
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.09, 0.6), matPost);
      base.position.set(0, 0.045, 0);
      base.receiveShadow = true;
      this.group.add(base);
    }
    // 底座滑块
    const slider = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.5), matDark);
    slider.position.set(0, 0.12, 0);
    slider.castShadow = true;
    this.group.add(slider);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.12), matPost);
    post.position.set(0, 0.34, -0.06);
    this.group.add(post);

    // 可倒下部分
    this.rig = new THREE.Group();
    this.rig.position.set(0, 0.5, 0);
    this.group.add(this.rig);

    const addPlate = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.rig.add(m);
      return m;
    };
    // 局部坐标以 rig 底部 y=0.5 为基准
    addPlate(0.56, 0.5, 0.075, matChest, 0, 0.82, 0); // 躯干 (世界 1.32)
    addPlate(0.43, 0.27, 0.075, matAbdomen, 0, 0.45, 0); // 腹部 (世界 0.95)
    addPlate(0.17, 0.58, 0.075, matArms, -0.375, 0.77, 0, 0, 0, 0.06);
    addPlate(0.17, 0.58, 0.075, matArms, 0.375, 0.77, 0, 0, 0, -0.06);
    addPlate(0.2, 0.64, 0.075, matLegs, -0.15, 0.0, 0);
    addPlate(0.2, 0.64, 0.075, matLegs, 0.15, 0.0, 0);
    // 头部（圆形）
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.08, 24), matHead);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 1.22, 0);
    head.castShadow = true;
    this.rig.add(head);
    // 躯干/腹部/头部 靶心
    const addBull = (r, y) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.02, 20), matRed);
      c.rotation.x = Math.PI / 2;
      c.position.set(0, y, 0.05);
      this.rig.add(c);
      const c2 = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.022, 16), matChest);
      c2.rotation.x = Math.PI / 2;
      c2.position.set(0, y, 0.053);
      this.rig.add(c2);
    };
    addBull(0.115, 0.86);
    addBull(0.075, 0.45);
    addBull(0.07, 1.22);
    // 头部小圆（保留金色底）
    const headCore = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.022, 16), matRed);
    headCore.rotation.x = Math.PI / 2;
    headCore.position.set(0, 1.22, 0.054);
    this.rig.add(headCore);
    // 背部支撑杆
    const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.06), matPost);
    backPost.position.set(0, 0.68, -0.075);
    this.rig.add(backPost);
    // 距离牌
    const labelMat = new THREE.SpriteMaterial({ map: makeLabelTexture(this.def.label, '#ffb24a'), transparent: true, depthWrite: false, toneMapped: false });
    this.label = new THREE.Sprite(labelMat);
    this.label.position.set(0, 2.2, 0);
    this.label.scale.set(1.15, 0.32, 1);
    this.group.add(this.label);

    this.hitboxes = TARGET_HITBOXES;
    this._syncHitZones();
  }

  _syncHitZones() {
    this.hitZones = TARGET_HITBOXES.map((h) => ({
      zone: h.zone, r: h.r, x: this.x + h.x, y: h.y, z: this.z + h.z,
    }));
  }

  update(dt, time) {
    if (this.kind === 'moving') {
      this.x = this.baseX + Math.sin(time * this.speed + this.phase) * this.range;
      this.group.position.x = this.x;
      this._syncHitZones();
    }
    if (this.state === 'down') {
      this.timer += dt;
      const k = smoothstep(clamp(this.timer / 0.16, 0, 1));
      this.rig.rotation.x = -1.42 * k;
      if (this.timer >= this.downDuration) {
        this.state = 'rising';
        this.timer = 0;
      }
    } else if (this.state === 'rising') {
      this.timer += dt;
      const k = 1 - smoothstep(clamp(this.timer / 0.26, 0, 1));
      this.rig.rotation.x = -1.42 * k;
      if (this.timer >= 0.26) {
        this.state = 'up';
        this.timer = 0;
        this.rig.rotation.x = 0;
        this.hittable = true;
      }
    }
    this.pulse = Math.max(0, this.pulse - dt * 5);
    const s = 1 + this.pulse * 0.04;
    this.rig.scale.set(s, s, s);
  }

  hit(zone) {
    if (!this.hittable) return false;
    this.hittable = false;
    this.state = 'down';
    this.timer = 0;
    this.pulse = 1;
    return true;
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    if (this.rail && this.rail.parent) this.rail.parent.remove(this.rail);
    if (this.railStrip && this.railStrip.parent) this.railStrip.parent.remove(this.railStrip);
  }
}
