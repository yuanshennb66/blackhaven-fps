// 攻防模式专属地图：沙二风格（DUST II）—— 全部建筑/掩体/拱门等由 sculta 模块拼装并合并渲染
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { World } from './world.js';
import { makeConcreteTexture } from './textures.js';

export const DUST_MODULE_FILES = [
  'd2_wall', 'd2_building', 'd2_arch', 'd2_door', 'd2_crate',
  'd2_platform', 'd2_tower', 'd2_stairs', 'd2_barrel', 'd2_annex',
];

// 预加载全部沙二模块，返回 { name: { items: [{geo, mat}], size } }（已居中且底部 y=0）
export async function loadDustModules(baseUrl, loader) {
  const out = {};
  for (const name of DUST_MODULE_FILES) {
    const gltf = await loader.loadAsync(`${baseUrl}assets/dust2/${name}.glb`);
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const raw = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      let geo = o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      raw.push({ geo, mat: mats[0] });
    });
    const box = new THREE.Box3();
    for (const r of raw) {
      r.geo.computeBoundingBox();
      box.union(r.geo.boundingBox);
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const shift = new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z);
    const items = raw.map((r) => {
      let g = r.geo.clone();
      g.applyMatrix4(shift);
      return { geo: g, mat: r.mat };
    });
    out[name] = { items, size };
  }
  return out;
}

export class Dust2World extends World {
  constructor(scene, renderer, modules, options = {}) {
    super(scene, renderer, { mapId: options.mapId || 'dust2', modules });
  }

  _sharedDustMat(src) {
    if (!this._d2MatCache) this._d2MatCache = new Map();
    const key = (src && src.name) || 'd2_mat';
    if (this._d2MatCache.has(key)) return this._d2MatCache.get(key);
    const m = new THREE.MeshStandardMaterial({
      name: key,
      color: src && src.color ? src.color.clone() : new THREE.Color(0.7, 0.6, 0.45),
      roughness: src && typeof src.roughness === 'number' ? src.roughness : 0.85,
      metalness: src && typeof src.metalness === 'number' ? src.metalness : 0.05,
    });
    this._d2MatCache.set(key, m);
    return m;
  }

  _place(name, x, z, { y = 0, rotY = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    const mod = this.dustModules[name];
    if (!mod) return null;
    const mat4 = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(sx, sy, sz),
    );
    for (const it of mod.items) {
      let g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
      g.applyMatrix4(mat4);
      for (const attr of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv'].includes(attr)) g.deleteAttribute(attr);
      }
      if (!g.attributes.uv) {
        const n = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      }
      const key = (it.mat && it.mat.name) || 'd2_mat';
      let b = this._d2Buckets.get(key);
      if (!b) {
        b = { mat: this._sharedDustMat(it.mat), geos: [] };
        this._d2Buckets.set(key, b);
      }
      b.geos.push(g);
    }
    return mod.size;
  }

  _flushDustBuckets() {
    let count = 0;
    for (const b of this._d2Buckets.values()) {
      if (!b.geos.length) continue;
      const merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      count++;
    }
    this.staticBucketCount = count;
  }

  // ================= 天空与光照（沙漠白昼） =================
  _buildDustSky() {
    const scene = this.scene;
    this.sunDir = new THREE.Vector3(-0.34, 0.66, -0.52).normalize();
    const geo = new THREE.SphereGeometry(440, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uSunDir: { value: this.sunDir.clone() } },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_Position.z = gl_Position.w;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        varying vec3 vDir;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 horizon = vec3(0.93, 0.83, 0.67);
          vec3 mid = vec3(0.42, 0.62, 0.84);
          vec3 zenith = vec3(0.13, 0.34, 0.68);
          vec3 col = mix(horizon, mid, smoothstep(0.0, 0.3, h));
          col = mix(col, zenith, smoothstep(0.24, 0.85, h));
          // 薄云
          float band = sin(d.x * 7.0 + d.z * 4.0 + h * 14.0) * 0.5 + 0.5;
          band *= smoothstep(0.03, 0.2, h) * (1.0 - smoothstep(0.3, 0.55, h));
          col = mix(col, vec3(1.0, 0.95, 0.86), band * 0.2);
          // 太阳
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.86, 0.62) * pow(sd, 9.0) * 0.32;
          col += vec3(1.0, 0.94, 0.8) * pow(sd, 64.0) * 0.5;
          col += vec3(1.0, 0.98, 0.9) * pow(sd, 900.0) * 3.2;
          if (h < 0.0) {
            col = mix(horizon * 0.86, vec3(0.62, 0.52, 0.38), clamp(-h * 5.0, 0.0, 1.0));
          }
          col += (hash(gl_FragCoord.xy) - 0.5) * 0.01;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);
    this.env = { fog: 0xdcc59b, fogNear: 72, fogFar: 235, bg: 0xdcc59b };

    const hemi = new THREE.HemisphereLight(0xd6e6ff, 0x8a6a44, 1.05);
    scene.add(hemi);
    const ambient = new THREE.AmbientLight(0x6a6a78, 0.3);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.9);
    sun.position.set(-62, 92, -82);
    sun.target.position.set(0, 0, 0);
    scene.add(sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -78; sc.right = 78; sc.top = 78; sc.bottom = -78;
    sc.near = 10; sc.far = 280;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.06;
    scene.add(sun);
    this.sun = sun;
    const fill = new THREE.DirectionalLight(0x8fb4ff, 0.4);
    fill.position.set(60, 44, 84);
    scene.add(fill);
    this.lights = [hemi, ambient, sun, fill];
  }

  // ================= 地图搭建 =================
  _buildDust2() {
    this._d2Buckets = new Map();
    this._buildDustSky();

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const sandTex = makeConcreteTexture({ base: [201, 172, 121], seed: 77, seams: false, aniso });
    sandTex.repeat.set(18, 18);
    const groundMat = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.97, metalness: 0.0 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(this.half * 2, this.half * 2), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
    const outerMat = new THREE.MeshStandardMaterial({ color: 0xc9a97a, roughness: 1, metalness: 0 });
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(720, 720), outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.08;
    this.group.add(outer);

    this._layoutDust2();
    this._flushDustBuckets();

    this.regions = [
      { text: 'T 出生', x: 0, z: 51, color: 'rgba(255,190,90,0.6)', size: 15 },
      { text: 'CT 出生', x: 0, z: -51, color: 'rgba(90,200,255,0.6)', size: 15 },
      { text: 'A 包点', x: 38.5, z: -28, color: 'rgba(255,90,70,0.72)', size: 17 },
      { text: 'B 包点', x: -38.5, z: -28, color: 'rgba(255,90,70,0.72)', size: 17 },
      { text: '中路', x: 0, z: 14, color: 'rgba(255,255,255,0.4)', size: 14 },
      { text: 'A 大道', x: 44, z: 14, color: 'rgba(255,255,255,0.4)', size: 13 },
      { text: 'A 小道', x: 20, z: -10, color: 'rgba(255,255,255,0.4)', size: 13 },
      { text: 'B 通道', x: -38, z: 16, color: 'rgba(255,255,255,0.4)', size: 13 },
    ];
    this.tagColors = {
      boundary: '#7a5a36', d2building: '#b08a54', d2wall: '#c9a36a', d2arch: '#c9a36a',
      d2crate: '#8f6a3a', d2platform: '#dcb97c', d2tower: '#c59a5e', d2barrel: '#4f6a7d', d2annex: '#c9a36a',
    };
    this.bombsites = {
      A: { id: 'A', x: 38.5, z: -28, r: 9.5, label: 'A 包点' },
      B: { id: 'B', x: -38.5, z: -28, r: 9.5, label: 'B 包点' },
    };
    this._defineDustSpawns();
  }

  _layoutDust2() {
    const H = 60;
    // 边界碰撞 + 高墙视觉
    this._addCollider(-H, H, -H, -58, 0, 7.4, { tag: 'boundary' });
    this._addCollider(-H, H, 58, H, 0, 7.4, { tag: 'boundary' });
    this._addCollider(-H, -56, -H, H, 0, 7.4, { tag: 'boundary' });
    this._addCollider(56, H, -H, H, 0, 7.4, { tag: 'boundary' });
    for (let i = 0; i < 15; i++) {
      const p = -56 + (i + 0.5) * 8;
      this._place('d2_wall', p, -59, { sx: 1, sy: 2.4, sz: 2.4 });
      this._place('d2_wall', p, 59, { sx: 1, sy: 2.4, sz: 2.4 });
      this._place('d2_wall', -58, p, { sx: 1, sy: 2.4, sz: 2.4, rotY: Math.PI / 2 });
      this._place('d2_wall', 58, p, { sx: 1, sy: 2.4, sz: 2.4, rotY: Math.PI / 2 });
    }

    // 实体街区（其余空间即通道）
    const blocks = [
      // 南侧（T 出生点一带）
      [-56, -44, 44, 54], [-56, -14, 54, 58], [46, 56, 44, 54], [14, 56, 54, 58],
      // z 34..44
      [-56, -44, 34, 44], [-32, -7, 34, 44], [7, 38, 34, 44], [50, 56, 34, 44],
      // z -12..34
      [-56, -44, -12, 34], [-32, -7, -12, 34], [7, 24, 8, 34], [7, 16, -12, 0], [24, 38, -12, 34], [50, 56, -12, 34],
      // A 大道长门两侧收窄
      [38, 40.4, 24, 32], [45.6, 50, 24, 32],
      // 北侧 z -44..-12
      [-56, -52, -44, -12], [-24, -7, -44, -12], [7, 12, -44, -12], [12, 16, -42, -12], [16, 24, -42, -24], [52, 56, -44, -12],
      // z -58..-44
      [-56, -24, -58, -44], [-24, -12, -58, -50], [12, 24, -58, -50], [24, 56, -58, -44],
      // CT 中路拱门两侧收口
      [-7, -2, -46, -42], [4, 7, -46, -42],
    ];
    for (const [x0, x1, z0, z1] of blocks) this._tileBlock(x0, x1, z0, z1);

    // 拱门 / 通道门
    this._placeArch(-3.3, 2);
    this._placeArch(3.3, 2);
    this._placeArch(43, 28);
    this._placeArch(-39, 36);
    this._placeArch(1, -44);
    this._placeArch(17, -46);
    this._placeArch(-17, -46);

    // 装饰性封闭木门（贴在建筑立面）
    this._place('d2_door', -12, 43.72);
    this._place('d2_door', 30, -43.72);
    this._place('d2_door', -30, -43.72);

    // 包点平台与台阶（可攀爬）
    this._placePlatform(41, -32);
    this._placeStairs(41, -29, -27, 4.0, 1.02, true);
    this._placePlatform(-41, -32);
    this._placeStairs(-41, -29, -27, 4.0, 1.02, true);

    // 哨塔（可攀爬至一层平台）
    this._placeTower(48.5, -39.5);
    this._placeTower(-48.5, -39.5);

    // 平顶附属屋（可攀爬）
    this._placeAnnex(27.5, -16.5, Math.PI / 2);
    this._placeAnnex(10.2, -51.5, Math.PI / 2);
    this._placeAnnex(-12.0, 55.5, Math.PI / 2);

    // 木箱掩体（部分可叠爬）
    const crates = [
      // A 包点平台
      [39.2, -33.6, 1.4, 1.02], [42.8, -30.6, 1.4, 1.02], [39.2, -33.6, 1.3, 2.42],
      // A 包点地面
      [30.0, -20.0, 1.4, 0], [32.4, -21.6, 1.2, 0], [47.2, -21.0, 1.4, 0], [29.0, -38.5, 1.4, 0], [33.5, -37.0, 1.2, 0],
      // B 包点
      [-43.0, -33.8, 1.4, 1.02], [-38.8, -30.4, 1.4, 1.02], [-43.0, -33.8, 1.3, 2.42],
      [-30.0, -20.0, 1.4, 0], [-32.4, -21.8, 1.2, 0], [-47.2, -21.0, 1.4, 0], [-29.0, -38.5, 1.4, 0],
      // 中路
      [-5.2, -8.0, 1.4, 0], [5.0, 14.0, 1.3, 0], [-4.8, 24.0, 1.2, 0], [4.8, -24.0, 1.4, 0], [5.2, -27.4, 1.2, 0],
      // A 大道
      [47.8, 16.0, 1.4, 0], [40.4, 6.0, 1.3, 0], [47.4, -4.0, 1.4, 0], [39.4, -6.5, 1.2, 0],
      // A 小道 / 猫道
      [22.2, 2.6, 1.2, 0], [21.8, -14.0, 1.4, 0], [17.4, -20.0, 1.2, 0],
      // B 通道
      [-34.6, 28.0, 1.4, 0], [-42.0, 18.0, 1.2, 0], [-34.0, 2.0, 1.3, 0],
      // T 出生点
      [-8.5, 47.0, 1.4, 0], [8.5, 46.5, 1.4, 0], [-8.5, 47.0, 1.2, 1.4],
      // CT 出生点
      [-8.5, -55.0, 1.4, 0], [8.5, -54.5, 1.4, 0],
    ];
    for (const [x, z, s, y] of crates) this._placeCrate(x, z, s, y);

    // 油桶
    const barrels = [
      [-13.2, 47.5], [13.2, 47.5], [50.0, -26.0], [26.6, -16.0], [-50.0, -18.0], [-26.4, -16.2],
      [-49.5, -27.5], [49.0, 24.0], [6.2, -15.0], [-6.2, 34.0],
    ];
    for (const [x, z] of barrels) this._placeBarrel(x, z);

    // ===== 新增：T / CT 出生点与各通道的补充建筑与掩体 =====
    // T 出生点两侧平顶小屋（可攀爬）
    this._placeAnnex(24, 49, 0);
    this._placeAnnex(-26, 49.5, 0);
    // T 出生点掩体
    this._placeCrate(-17, 47.0, 1.4, 0);
    this._placeCrate(-17, 47.0, 1.2, 1.4);
    this._placeCrate(16.5, 46.0, 1.4, 0);
    this._placeCrate(16.5, 46.0, 1.2, 1.4);
    this._placeBarrel(-15.2, 52.2);
    this._placeBarrel(15.2, 52.0);
    // CT 出生点掩体
    this._placeCrate(-18.4, -47.6, 1.4, 0);
    this._placeCrate(-18.4, -47.6, 1.2, 1.4);
    this._placeCrate(18.4, -47.6, 1.4, 0);
    this._placeCrate(18.4, -47.6, 1.2, 1.4);
    this._placeBarrel(-21.5, -45.2);
    this._placeBarrel(21.5, -45.2);
    // 中路掩体
    this._placeCrate(-4.8, 12.5, 1.3, 0);
    this._placeCrate(5.2, 6.5, 1.2, 0);
    this._placeBarrel(-5.6, 36.5);
    this._placeBarrel(4.6, -34.5);
    // A 大道掩体
    this._placeCrate(47.4, 8.5, 1.4, 0);
    this._placeCrate(41.0, 21.5, 1.3, 0);
    this._placeBarrel(48.8, 1.0);
    this._placeBarrel(39.2, 12.5);
    // B 通道掩体
    this._placeCrate(-38.5, 8.5, 1.4, 0);
    this._placeCrate(-41.8, 28.6, 1.3, 0);
    this._placeBarrel(-42.6, 8.2);
    this._placeBarrel(-36.2, 13.0);
    // A 包点 / B 包点补充掩体
    this._placeCrate(44.6, -25.6, 1.4, 0);
    this._placeCrate(43.6, -38.0, 1.3, 0);
    this._placeBarrel(34.8, -29.5);
    this._placeCrate(-34.8, -39.5, 1.4, 0);
    this._placeCrate(-26.8, -30.5, 1.3, 0);
    this._placeBarrel(-42.0, -23.5);
    this._placeBarrel(-34.2, -15.0);
    // 猫道 / A 小道掩体
    this._placeCrate(22.6, -8.0, 1.3, 0);
    this._placeBarrel(17.0, -8.5);

    // 包点地面标识
    this._addBombsiteDecal('A', 38.5, -24.5);
    this._addBombsiteDecal('B', -38.5, -24.5);
  }

  _tileBlock(x0, x1, z0, z1, style = 'auto') {
    const w = x1 - x0;
    const d = z1 - z0;
    if (style === 'auto') style = (w >= 7 && d >= 7) ? 'building' : 'wall';
    if (style === 'building') {
      const cols = Math.max(1, Math.round(w / 10));
      const rows = Math.max(1, Math.round(d / 8));
      const sx = w / (cols * 10);
      const sz = d / (rows * 8);
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const bx = x0 + (i + 0.5) * (w / cols);
          const bz = z0 + (j + 0.5) * (d / rows);
          const hVar = ((i * 7 + j * 13 + Math.round(x0 + z0)) % 3 === 0) ? 0.86 : 1.0;
          this._place('d2_building', bx, bz, { sx, sy: hVar, sz, rotY: ((i + j) % 2) * Math.PI });
        }
      }
      this._addCollider(x0, x1, z0, z1, 0, 7.2, { walkable: true, tag: 'd2building' });
    } else {
      if (w >= d) {
        const n = Math.max(1, Math.round(w / 8));
        const k = Math.max(1, Math.round(d / 0.8));
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < k; j++) {
            this._place('d2_wall', x0 + (i + 0.5) * (w / n), z0 + (j + 0.5) * (d / k), { sx: w / (n * 8), sz: d / (k * 0.8) });
          }
        }
      } else {
        const n = Math.max(1, Math.round(d / 8));
        const k = Math.max(1, Math.round(w / 0.8));
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < k; j++) {
            this._place('d2_wall', x0 + (j + 0.5) * (w / k), z0 + (i + 0.5) * (d / n), { rotY: Math.PI / 2, sx: d / (n * 8), sz: w / (k * 0.8) });
          }
        }
      }
      this._addCollider(x0, x1, z0, z1, 0, 3.0, { walkable: true, tag: 'd2wall' });
    }
  }

  _placeArch(x, z) {
    this._place('d2_arch', x, z);
    this._addCollider(x - 3.0, x - 1.6, z - 0.46, z + 0.46, 0, 4.7, { walkable: true, tag: 'd2arch' });
    this._addCollider(x + 1.6, x + 3.0, z - 0.46, z + 0.46, 0, 4.7, { walkable: true, tag: 'd2arch' });
    this._addCollider(x - 1.6, x + 1.6, z - 0.46, z + 0.46, 3.0, 4.7, { walkable: false, tag: 'd2arch' });
  }

  _placeCrate(x, z, size = 1.4, y = 0) {
    const s = size / 1.4;
    this._place('d2_crate', x, z, { y, sx: s, sy: s, sz: s });
    this._addCollider(x - size / 2, x + size / 2, z - size / 2, z + size / 2, y, y + size, { walkable: true, tag: 'd2crate' });
  }

  _placeBarrel(x, z) {
    this._place('d2_barrel', x, z);
    this._addCollider(x - 0.33, x + 0.33, z - 0.33, z + 0.33, 0, 0.93, { walkable: true, tag: 'd2barrel' });
  }

  _placePlatform(x, z) {
    this._place('d2_platform', x, z);
    this._addCollider(x - 4.08, x + 4.08, z - 3.08, z + 3.08, 0, 1.02, { walkable: true, tag: 'd2platform' });
  }

  _placeStairs(x, z0, z1, width, hTop, topAtZ0) {
    // z0 < z1；topAtZ0 表示 z0 处为顶部
    const len = z1 - z0;
    const zc = (z0 + z1) / 2;
    const rotY = topAtZ0 ? Math.PI / 2 : -Math.PI / 2;
    this._place('d2_stairs', x, zc, { rotY, sx: len / 4, sy: hTop / 1.2, sz: width / 4 });
    this.ramps.push({
      x0: x - width / 2, x1: x + width / 2, z0, z1,
      h0: topAtZ0 ? hTop : 0, h1: topAtZ0 ? 0 : hTop, axis: 'z',
    });
  }

  _placeTower(x, z) {
    this._place('d2_tower', x, z);
    this._addCollider(x - 2.1, x + 2.1, z - 2.1, z + 2.1, 0, 2.9, { walkable: true, tag: 'd2tower' });
    this._addCollider(x - 2.45, x + 2.45, z - 2.45, z + 2.45, 2.9, 3.1, { walkable: true, tag: 'd2tower' });
    this._addCollider(x - 1.4, x + 1.4, z - 1.4, z + 1.4, 3.1, 6.72, { walkable: false, tag: 'd2tower' });
  }

  _placeAnnex(x, z, rotY = 0) {
    this._place('d2_annex', x, z, { rotY });
    const swapped = Math.abs(Math.sin(rotY)) > 0.7;
    const hw = swapped ? 1.6 : 2.1;
    const hd = swapped ? 2.1 : 1.6;
    this._addCollider(x - hw, x + hw, z - hd, z + hd, 0, 2.97, { walkable: true, tag: 'd2annex' });
  }

  _addBombsiteDecal(letter, x, z) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(196, 44, 30, 0.9)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 94, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(196, 44, 30, 0.9)';
    ctx.font = 'bold 148px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, 128, 136);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.88 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.04, z);
    mesh.renderOrder = 1;
    this.group.add(mesh);
  }

  _defineDustSpawns() {
    const raw = [
      [0, 50, 'alpha'], [-5, 53, 'alpha'], [5, 53, 'alpha'], [-10, 51, 'alpha'], [10, 51, 'alpha'],
      [0, -50, 'bravo'], [-6, -51.5, 'bravo'], [6, -51.5, 'bravo'], [-8, -47, 'bravo'], [8, -47, 'bravo'],
    ];
    this.spawnPoints = raw.map(([x, z, side], i) => ({ id: i, x, z, side, lookX: 0, lookZ: 0 }));
  }
}
