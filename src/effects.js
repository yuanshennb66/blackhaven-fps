import * as THREE from 'three';
import { makeDecalTexture, makeMuzzleTexture, makeGlowTexture } from './textures.js';
import { randRange } from './utils.js';

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'effects';
    scene.add(this.group);

    this.decalTex = makeDecalTexture();
    this.muzzleTex = makeMuzzleTexture();
    this.sparkTex = makeGlowTexture('255,235,200');
    this.dustTex = makeGlowTexture('210,190,165');

    this._initTracers();
    this._initParticles();
    this._initDecals();
    this._initShells();
    this._initMuzzleFlashes();
  }

  _initTracers() {
    this.tracers = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffe0a0, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.075, active: false, width: 0.018 });
    }
    this.tracerIdx = 0;
  }

  spawnTracer(from, to, { color = 0xffe0a0, width = 0.018, life = 0.075 } = {}) {
    const t = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.4) return;
    t.mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    t.mesh.lookAt(to.x, to.y, to.z);
    t.mesh.scale.set(width, width, len);
    t.mat.color.setHex(color);
    t.mat.opacity = 0.9;
    t.mesh.visible = true;
    t.life = life;
    t.maxLife = life;
    t.active = true;
    t.width = width;
  }

  _initParticles() {
    this.particles = [];
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.sparkTex, color: 0xffd28a, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.particles.push({
        sprite, mat, active: false, life: 0, maxLife: 0, vx: 0, vy: 0, vz: 0, gravity: -12, size: 0.1, grow: 0, dust: false, drag: 0.98,
      });
    }
    this.particleIdx = 0;
  }

  spawnSpark(pos, normal, { count = 5, color = 0xffc46a, speed = 3.2, size = 0.11, spread = 0.75, gravity = -11, dust = false } = {}) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleIdx];
      this.particleIdx = (this.particleIdx + 1) % this.particles.length;
      const dir = new THREE.Vector3(
        normal.x + randRange(-spread, spread),
        normal.y + randRange(-spread * 0.5, spread),
        normal.z + randRange(-spread, spread)
      ).normalize();
      const sp = speed * randRange(0.35, 1.1);
      p.vx = dir.x * sp;
      p.vy = dir.y * sp + (dust ? 0.5 : 0.4);
      p.vz = dir.z * sp;
      p.gravity = dust ? -0.6 : gravity;
      p.sprite.position.set(pos.x + normal.x * 0.04, pos.y + normal.y * 0.04, pos.z + normal.z * 0.04);
      p.mat.map = dust ? this.dustTex : this.sparkTex;
      p.mat.color.setHex(color);
      p.mat.blending = dust ? THREE.NormalBlending : THREE.AdditiveBlending;
      p.mat.opacity = dust ? 0.4 : 0.95;
      p.dust = dust;
      p.size = dust ? size * randRange(2.0, 3.2) : size * randRange(0.6, 1.4);
      p.grow = dust ? 0.8 : -0.25;
      p.sprite.scale.setScalar(p.size);
      p.sprite.visible = true;
      p.life = dust ? randRange(0.45, 0.8) : randRange(0.16, 0.36);
      p.maxLife = p.life;
      p.drag = dust ? 0.92 : 0.985;
      p.active = true;
    }
  }

  spawnHitBurst(pos, color = 0xff9a4a) {
    this.spawnSpark(pos, new THREE.Vector3(0, 0.5, 0), { count: 6, color, speed: 2.6, size: 0.12, spread: 1.0, gravity: -8 });
  }

  _initDecals() {
    this.decals = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.decalTex, transparent: true, opacity: 0.92, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.decals.push({ mesh, mat, life: 0, active: false });
    }
    this.decalIdx = 0;
  }

  spawnDecal(point, normal, scale = 0.16) {
    if (!normal) return;
    const d = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.decals.length;
    d.mesh.position.set(point.x + normal.x * 0.018, point.y + normal.y * 0.018, point.z + normal.z * 0.018);
    d.mesh.lookAt(point.x + normal.x, point.y + normal.y, point.z + normal.z);
    d.mesh.rotateZ(Math.random() * Math.PI * 2);
    d.mesh.scale.setScalar(scale * randRange(0.8, 1.25));
    d.mat.opacity = 0.92;
    d.mesh.visible = true;
    d.life = 18;
    d.active = true;
  }

  _initShells() {
    this.shells = [];
    const geo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.032, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc9a14e, metalness: 0.9, roughness: 0.3 });
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.castShadow = false;
      this.group.add(mesh);
      this.shells.push({ mesh, active: false, life: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0 });
    }
    this.shellIdx = 0;
  }

  spawnShell(pos, right, up, back, forward) {
    const s = this.shells[this.shellIdx];
    this.shellIdx = (this.shellIdx + 1) % this.shells.length;
    s.mesh.position.copy(pos);
    s.vx = right.x * randRange(1.4, 2.4) + back.x * 0.35 + forward.x * randRange(-0.2, 0.3);
    s.vy = randRange(1.1, 1.9);
    s.vz = right.z * randRange(1.4, 2.4) + back.z * 0.35 + forward.z * randRange(-0.2, 0.3);
    s.rx = randRange(-14, 14);
    s.ry = randRange(-10, 10);
    s.rz = randRange(-14, 14);
    s.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    s.mesh.visible = true;
    s.life = 1.7;
    s.active = true;
  }

  _initMuzzleFlashes() {
    this.flashes = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.muzzleTex, color: 0xffd9a0, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.flashes.push({ sprite, mat, life: 0, active: false });
    }
    this.flashIdx = 0;
  }

  spawnMuzzleFlash(pos, scale = 0.55, color = 0xffd9a0) {
    const f = this.flashes[this.flashIdx];
    this.flashIdx = (this.flashIdx + 1) % this.flashes.length;
    f.sprite.position.copy(pos);
    f.sprite.scale.setScalar(scale * randRange(0.8, 1.25));
    f.mat.color.setHex(color);
    f.mat.rotation = Math.random() * Math.PI * 2;
    f.mat.opacity = 1;
    f.sprite.visible = true;
    f.life = 0.055;
    f.active = true;
  }

  update(dt) {
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }
      const k = t.life / t.maxLife;
      t.mat.opacity = k * 0.9;
      t.mesh.scale.x = t.width * (0.4 + k * 0.6);
      t.mesh.scale.y = t.width * (0.4 + k * 0.6);
    }
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag;
      p.vz *= drag;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      if (p.sprite.position.y < 0.02) {
        p.sprite.position.y = 0.02;
        p.vy = Math.abs(p.vy) * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const k = p.life / p.maxLife;
      p.size = Math.max(0.01, p.size + p.grow * dt);
      p.sprite.scale.setScalar(p.size);
      p.mat.opacity = (p.dust ? 0.42 : 0.95) * k;
    }
    for (const d of this.decals) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
      } else if (d.life < 1.5) {
        d.mat.opacity = d.life / 1.5 * 0.92;
      }
    }
    for (const s of this.shells) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vy -= 12 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.rx * dt;
      s.mesh.rotation.y += s.ry * dt;
      s.mesh.rotation.z += s.rz * dt;
      if (s.mesh.position.y < 0.03) {
        s.mesh.position.y = 0.03;
        s.vy = Math.abs(s.vy) * 0.35;
        s.vx *= 0.55;
        s.vz *= 0.55;
        s.rx *= 0.5;
        s.rz *= 0.5;
      }
    }
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.sprite.visible = false;
      } else {
        f.mat.opacity = Math.min(1, f.life / 0.04);
      }
    }
  }

  clear() {
    for (const t of this.tracers) { t.active = false; t.mesh.visible = false; }
    for (const p of this.particles) { p.active = false; p.sprite.visible = false; }
    for (const d of this.decals) { d.active = false; d.mesh.visible = false; }
    for (const s of this.shells) { s.active = false; s.mesh.visible = false; }
    for (const f of this.flashes) { f.active = false; f.sprite.visible = false; }
  }
}
