import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_HALF, DUEL_ARENA_HALF, TRAINING_SPAWN } from './config.js';
import { rayAABB, clamp, lerp } from './utils.js';
import {
  makeGroundTexture, makeConcreteTexture, makeContainerTexture, makeCrateTexture, makeMetalCrateTexture,
  makeHazardTexture, makeBarrelTexture, makeSignTexture, makeLabelTexture, makeGlowTexture,
  makeRangeMarkerTexture, makeBullseyeTexture, makeBannerTexture,
} from './textures.js';

const HALF = ARENA_HALF;

export class World {
  constructor(scene, renderer, options = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.group.name = 'world';
    scene.add(this.group);

    this.colliders = [];
    this.ramps = [];
    this.spawnPoints = [];
    this.coverPoints = [];
    this.animated = [];
    this.pointLights = [];
    this.lights = [];
    this.sun = null;
    this.sky = null;
    this.regions = [];
    this.tagColors = null;
    this.env = { fog: 0xb07a66, fogNear: 55, fogFar: 215, bg: 0xb07a66 };

    if (options.mapId === 'dust2' || options.mapId === 'duel') {
      // 沙二攻防地图 / 一打一竞技场（由 Dust2World / DuelWorld 子类提供搭建方法）
      const isDuel = options.mapId === 'duel';
      this.mapId = options.mapId;
      this.half = isDuel ? DUEL_ARENA_HALF : 60;
      this.navCell = 2;
      this.navSize = Math.round((this.half * 2) / this.navCell);
      this.navBlocked = new Uint8Array(this.navSize * this.navSize);
      this.dustModules = options.modules || {};
      if (isDuel) this._buildDuelArena();
      else this._buildDust2();
      this._buildCoverPoints();
      this._buildNavGrid();
      this._validateSpawns();
      return;
    }

    this.mapId = 'port';
    this.half = ARENA_HALF;
    this.navSize = 40;
    this.navCell = 4;
    this.navBlocked = new Uint8Array(this.navSize * this.navSize);

    this._initMaterials();
    this._buildSky();
    this._buildGround();
    this._buildBoundary();
    this._buildCentralPlatform();
    this._buildTrainingLane();
    this._buildWarehouseA();
    this._buildContainerYard();
    this._buildTankFarm();
    this._buildRepairDepot();
    this._buildLanes();
    this._buildCheckpoint();
    this._buildNorthPost();
    this._buildPumpHouse();
    this._buildExtraCover();
    this._buildPolesAndMast();
    this._buildSigns();
    this._buildSkyline();
    this._buildDust();
    this._defineSpawns();
    this._buildCoverPoints();
    this._buildNavGrid();
    this._validateSpawns();
    this._mergeStaticMeshes();
  }

  // 切换地图显隐（双地图共存于场景中，仅激活当前地图的网格与灯光）
  setActive(on) {
    this.group.visible = on;
    if (this.sky) this.sky.visible = on;
    for (const l of this.lights || []) l.visible = on;
  }

  // 将静态环境网格按材质合并，显著降低 Draw Call（移动端帧率关键优化）
  _mergeStaticMeshes() {
    this.group.updateMatrixWorld(true);
    const buckets = new Map();
    const remove = [];
    const allowed = new Set(['position', 'normal', 'uv']);
    const walk = (obj, noMerge) => {
      if (obj.userData && obj.userData.noMerge) noMerge = true;
      if (obj.isMesh && !noMerge && obj.material && !Array.isArray(obj.material)) {
        const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
        let b = buckets.get(key);
        if (!b) {
          b = { mat: obj.material, cast: obj.castShadow, receive: obj.receiveShadow, geos: [] };
          buckets.set(key, b);
        }
        const geo = obj.geometry.clone();
        geo.applyMatrix4(obj.matrixWorld);
        for (const name of Object.keys(geo.attributes)) {
          if (!allowed.has(name)) geo.deleteAttribute(name);
        }
        if (!geo.attributes.uv) {
          // 理论上不会发生；若缺失 uv 则跳过合并，避免材质采样异常
          return;
        }
        b.geos.push(geo);
        remove.push(obj);
      }
      for (const child of [...obj.children]) walk(child, noMerge);
    };
    walk(this.group, false);
    let mergedCount = 0;
    for (const b of buckets.values()) {
      if (!b.geos.length) continue;
      const merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
      if (!merged) {
        // 合并失败则回退为独立网格（不应发生）
        for (let i = 0; i < b.geos.length; i++) {
          const m = new THREE.Mesh(b.geos[i], b.mat);
          m.castShadow = b.cast; m.receiveShadow = b.receive;
          this.group.add(m);
        }
        continue;
      }
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      if (b.mat.transparent) mesh.renderOrder = 2;
      this.group.add(mesh);
      mergedCount++;
    }
    for (const obj of remove) {
      if (obj.parent) obj.parent.remove(obj);
    }
    this.staticBucketCount = mergedCount;
  }

  // ================= 材质与纹理 =================
  _initMaterials() {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.aniso = aniso;
    const std = (opts) => new THREE.MeshStandardMaterial(opts);

    const groundTex = makeGroundTexture(aniso);
    const concreteTex = makeConcreteTexture({ base: [132, 128, 120], seed: 7, aniso });
    concreteTex.repeat.set(2, 1.4);
    const concreteTopTex = makeConcreteTexture({ base: [120, 117, 110], seed: 19, seams: true, aniso });
    concreteTopTex.repeat.set(4, 4);
    const concreteDarkTex = makeConcreteTexture({ base: [92, 90, 86], seed: 23, seams: true, aniso });
    concreteDarkTex.repeat.set(2, 1.5);
    const roofTex = makeConcreteTexture({ base: [76, 79, 84], seed: 31, seams: true, aniso });
    roofTex.repeat.set(4, 3);
    const hazardTex = makeHazardTexture(aniso);
    const crateTex = makeCrateTexture(3, aniso);
    const crateTex2 = makeCrateTexture(41, aniso);
    const metalCrateTex = makeMetalCrateTexture(9, aniso);
    const barrelTex = makeBarrelTexture(aniso);

    const containerColors = {
      teal: ['#2f6f72', 'BHXU 4821', 11],
      rust: ['#9e4f2d', 'BHXU 7134', 12],
      sand: ['#ad8753', 'BHXU 2068', 13],
      blue: ['#3f5f7a', 'BHXU 9350', 14],
      orange: ['#bd6429', 'BHXU 5517', 15],
      olive: ['#5c6645', 'BHXU 1082', 16],
      gray: ['#5d6268', 'BHXU 3329', 17],
    };
    const containerMats = {};
    for (const [k, [hex, code, seed]] of Object.entries(containerColors)) {
      const tex = makeContainerTexture(hex, code, seed, aniso);
      containerMats[k] = std({ map: tex, roughness: 0.62, metalness: 0.32 });
    }

    this.mats = {
      ground: std({ map: groundTex, roughness: 0.96, metalness: 0.02 }),
      concrete: std({ map: concreteTex, roughness: 0.92, metalness: 0.04 }),
      concreteTop: std({ map: concreteTopTex, roughness: 0.92, metalness: 0.04 }),
      concreteDark: std({ map: concreteDarkTex, roughness: 0.92, metalness: 0.05 }),
      roof: std({ map: roofTex, roughness: 0.8, metalness: 0.25 }),
      roofTrim: std({ color: 0x3a3d42, roughness: 0.6, metalness: 0.55 }),
      hazard: std({ map: hazardTex, roughness: 0.7, metalness: 0.15 }),
      crateWood: std({ map: crateTex, roughness: 0.86, metalness: 0.02 }),
      crateWood2: std({ map: crateTex2, roughness: 0.86, metalness: 0.02 }),
      crateMetal: std({ map: metalCrateTex, roughness: 0.55, metalness: 0.5 }),
      barrel: std({ map: barrelTex, roughness: 0.58, metalness: 0.45 }),
      metalDark: std({ color: 0x2e3237, roughness: 0.52, metalness: 0.72 }),
      metalMid: std({ color: 0x6a7078, roughness: 0.45, metalness: 0.75 }),
      metalLight: std({ color: 0xb7bcc2, roughness: 0.32, metalness: 0.85 }),
      steelRust: std({ color: 0x7a4a32, roughness: 0.72, metalness: 0.45 }),
      sandbag: std({ color: 0x9b8a68, roughness: 0.96, metalness: 0.0 }),
      sandbag2: std({ color: 0x8c7c5e, roughness: 0.96, metalness: 0.0 }),
      sandbag3: std({ color: 0xa89774, roughness: 0.96, metalness: 0.0 }),
      pole: std({ color: 0x34383d, roughness: 0.55, metalness: 0.65 }),
      lamp: std({ color: 0xfff2d0, emissive: 0xffc27a, emissiveIntensity: 3.2, roughness: 0.3 }),
      lampCool: std({ color: 0xdff2ff, emissive: 0x9fd4ff, emissiveIntensity: 2.4, roughness: 0.3 }),
      glass: std({ color: 0x1b2834, roughness: 0.15, metalness: 0.6, emissive: 0x0e1a26, emissiveIntensity: 0.6 }),
      tankCream: std({ color: 0xb9ae94, roughness: 0.55, metalness: 0.4 }),
      tankGreen: std({ color: 0x76877a, roughness: 0.55, metalness: 0.4 }),
      tankGray: std({ color: 0x848a90, roughness: 0.52, metalness: 0.45 }),
      beacon: std({ color: 0xff3b2f, emissive: 0xff2a1a, emissiveIntensity: 3.0, roughness: 0.3 }),
      skylineA: new THREE.MeshBasicMaterial({ color: 0x3a3f55, fog: true }),
      skylineB: new THREE.MeshBasicMaterial({ color: 0x2d3146, fog: true }),
      skylineC: new THREE.MeshBasicMaterial({ color: 0x51415a, fog: true }),
      outerGround: std({ color: 0x8c6b52, roughness: 1, metalness: 0 }),
      container: containerMats,
    };
  }

  // ================= 天空与光照 =================
  _buildSky() {
    const scene = this.scene;
    this.sunDir = new THREE.Vector3(-0.46, 0.2, -0.86).normalize();
    const geo = new THREE.SphereGeometry(420, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
      },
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
          vec3 horizon = vec3(0.96, 0.56, 0.35);
          vec3 warm = vec3(0.78, 0.45, 0.42);
          vec3 mid = vec3(0.30, 0.28, 0.46);
          vec3 zenith = vec3(0.045, 0.075, 0.19);
          vec3 col = mix(horizon, warm, smoothstep(0.0, 0.12, h));
          col = mix(col, mid, smoothstep(0.08, 0.34, h));
          col = mix(col, zenith, smoothstep(0.28, 0.82, h));
          // 高层薄云
          float band = sin(d.x * 9.0 + d.z * 5.0 + h * 16.0) * 0.5 + 0.5;
          band *= smoothstep(0.02, 0.22, h) * (1.0 - smoothstep(0.28, 0.52, h));
          col = mix(col, vec3(0.95, 0.68, 0.58), band * 0.18);
          // 太阳与光晕
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.52, 0.22) * pow(sd, 7.0) * 0.42;
          col += vec3(1.0, 0.72, 0.4) * pow(sd, 48.0) * 0.55;
          col += vec3(1.0, 0.92, 0.75) * pow(sd, 900.0) * 3.0;
          // 地平线以下
          if (h < 0.0) {
            col = mix(horizon * 0.72, vec3(0.32, 0.27, 0.26), clamp(-h * 5.0, 0.0, 1.0));
          }
          // 轻微抖动去色带
          col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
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
    scene.fog = new THREE.Fog(0xb07a66, 55, 215);
    scene.background = new THREE.Color(0xb07a66);

    const hemi = new THREE.HemisphereLight(0x9bb6ff, 0x5a4032, 1.15);
    scene.add(hemi);

    const ambient = new THREE.AmbientLight(0x3a4260, 0.38);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xffc48e, 2.7);
    sun.position.set(-70, 62, -96);
    sun.target.position.set(0, 0, 0);
    scene.add(sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -98;
    sc.right = 98;
    sc.top = 98;
    sc.bottom = -98;
    sc.near = 10;
    sc.far = 260;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.06;
    scene.add(sun);
    this.sun = sun;

    // 冷色补光，让背光面不至于死黑
    const fill = new THREE.DirectionalLight(0x6d8cff, 0.45);
    fill.position.set(60, 40, 80);
    scene.add(fill);
    this.lights = [hemi, ambient, sun, fill];
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(160, 160);
    const ground = new THREE.Mesh(geo, this.mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    const outer = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), this.mats.outerGround);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.08;
    this.group.add(outer);

    // 训练场射击线
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xe7c05a, roughness: 0.8, transparent: true, opacity: 0.85 });
    const line = new THREE.Mesh(new THREE.BoxGeometry(11, 0.02, 0.35), lineMat);
    line.position.set(0, 0.02, TRAINING_SPAWN.z);
    line.receiveShadow = true;
    this.group.add(line);
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(11, 0.02, 0.1), lineMat);
    line2.position.set(0, 0.02, TRAINING_SPAWN.z - 0.75);
    this.group.add(line2);
  }

  _buildBoundary() {
    const m = this.mats.concreteDark;
    this._wall(0, -HALF - 0.75, 163, 1.5, 6.4, 0, m, 'boundary');
    this._wall(0, HALF + 0.75, 163, 1.5, 6.4, 0, m, 'boundary');
    this._wall(-HALF - 0.75, 0, 1.5, 163, 6.4, 0, m, 'boundary');
    this._wall(HALF + 0.75, 0, 1.5, 163, 6.4, 0, m, 'boundary');
    // 顶部压顶
    const capMat = this.mats.roofTrim;
    for (const [x, z, w, d] of [[0, -HALF - 0.75, 163.6, 1.9], [0, HALF + 0.75, 163.6, 1.9], [-HALF - 0.75, 0, 1.9, 163.6], [HALF + 0.75, 0, 1.9, 163.6]]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), capMat);
      cap.position.set(x, 6.55, z);
      this.group.add(cap);
    }
    // 墙面装饰柱与警示带
    for (let i = -60; i <= 60; i += 20) {
      const postN = new THREE.Mesh(new THREE.BoxGeometry(1.0, 6.5, 0.45), this.mats.concrete);
      postN.position.set(i, 3.25, -HALF + 0.25);
      this.group.add(postN);
      const postS = postN.clone();
      postS.position.z = HALF - 0.25;
      this.group.add(postS);
      const postW = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.5, 1.0), this.mats.concrete);
      postW.position.set(-HALF + 0.25, 3.25, i);
      this.group.add(postW);
      const postE = postW.clone();
      postE.position.x = HALF - 0.25;
      this.group.add(postE);
    }
    // 四角边界灯带
    for (const [x, z] of [[-HALF + 0.3, -HALF + 0.3], [HALF - 0.3, -HALF + 0.3], [-HALF + 0.3, HALF - 0.3], [HALF - 0.3, HALF - 0.3]]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.4, 0.25), this.mats.lamp);
      strip.position.set(x, 2.4, z);
      this.group.add(strip);
    }
  }

  // ================= 中央指挥平台 =================
  _buildCentralPlatform() {
    const y0 = 0;
    const H = 3.0;
    this._solidBox({ x: 0, z: 0, w: 14, d: 14, h: H, y: 0, mat: this.mats.concreteTop, walkable: true, tag: 'platform' });
    // 侧面警示带
    for (const [x, z, w, d] of [[0, 6.97, 14.0, 0.08], [0, -6.97, 14.0, 0.08], [6.97, 0, 0.08, 14.0], [-6.97, 0, 0.08, 14.0]]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, d), this.mats.hazard);
      strip.position.set(x, 2.6, z);
      this.group.add(strip);
    }
    // 南北坡道
    this._addRamp({ x: 0, z0: 7, z1: 15, width: 4.2, hTop: H, topAtZ0: true });
    this._addRamp({ x: 0, z0: -15, z1: -7, width: 4.2, hTop: H, topAtZ0: false });

    // 顶部掩体：东西两侧矮墙
    this._solidBox({ x: -6.35, z: 0.6, w: 0.5, d: 7.2, h: 1.2, y: H, mat: this.mats.concrete, walkable: true, tag: 'cover' });
    this._solidBox({ x: 6.35, z: 0.6, w: 0.5, d: 7.2, h: 1.2, y: H, mat: this.mats.concrete, walkable: true, tag: 'cover' });
    // 顶部沙袋与箱体
    this._addSandbags(4.3, -4.6, 0, 2.8, H);
    this._addSandbags(-4.3, 4.6, 0, 2.8, H);
    this._addCrate(-4.8, -4.8, 1.25, 1.25, H, 'metal');
    this._addCrate(-4.8, -4.8, 1.25, 1.25, H + 1.25, 'metal');
    this._addCrate(4.9, 4.9, 1.15, 1.15, H, 'wood');
    // 顶部探照灯塔
    this._buildMast(5.1, -2.5, H);

    // 平台四角地面掩体
    this._addBarrier(-10.6, 9.6, 0);
    this._addBarrier(10.6, -9.6, 0);
    this._addBarrier(10.2, 10.6, Math.PI / 2);
    this._addBarrier(-10.2, -10.6, Math.PI / 2);
    this._addCrate(-11.2, -9.2, 1.35, 1.35, 0, 'wood');
    this._addCrate(-11.2, -9.2, 1.1, 1.1, 1.35, 'metal');
    this._addCrate(11.2, 8.6, 1.35, 1.35, 0, 'metal');
    this._addBarrel(-12.2, 9.4);
    this._addBarrel(12.0, -8.2);
  }

  _addRamp({ x, z0, z1, width, hTop, topAtZ0 }) {
    const length = Math.abs(z1 - z0);
    const zc = (z0 + z1) / 2;
    const angle = Math.atan2(hTop, length) * (topAtZ0 ? 1 : -1);
    const slant = Math.hypot(length, hTop);
    const thick = 0.26;
    const topCenterY = hTop / 2;
    const boxGeo = new THREE.BoxGeometry(width, thick, slant);
    const ramp = new THREE.Mesh(boxGeo, this.mats.concreteTop);
    ramp.position.set(x, topCenterY - Math.cos(angle) * thick / 2, zc - Math.sin(angle) * thick / 2);
    ramp.rotation.x = angle;
    ramp.castShadow = true;
    ramp.receiveShadow = true;
    this.group.add(ramp);

    // 侧边护轨
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, slant), this.mats.roofTrim);
      rail.position.set(x + sx * (width / 2 - 0.05), topCenterY + 0.16 - Math.cos(angle) * thick / 2, zc - Math.sin(angle) * thick / 2);
      rail.rotation.x = angle;
      rail.castShadow = true;
      this.group.add(rail);
      // 防滑条
      for (let i = 0; i < 7; i++) {
        const t = (i + 0.5) / 7;
        const zz = lerp(z0, z1, t);
        const yy = lerp(topAtZ0 ? hTop : 0, topAtZ0 ? 0 : hTop, t);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.035, 0.16), this.mats.hazard);
        strip.position.set(x, yy + 0.025, zz);
        strip.rotation.x = angle;
        this.group.add(strip);
      }
    }

    const h0 = topAtZ0 ? hTop : 0;
    const h1 = topAtZ0 ? 0 : hTop;
    this.ramps.push({
      x0: x - width / 2,
      x1: x + width / 2,
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
      h0: z0 < z1 ? h0 : h1,
      h1: z0 < z1 ? h1 : h0,
      axis: 'z',
    });
  }

  _buildMast(x, z, baseY) {
    const g = new THREE.Group();
    g.userData.noMerge = true;
    g.position.set(x, baseY, z);
    const legMat = this.mats.metalDark;
    // 三脚桁架
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 6.2, 6), legMat);
      leg.position.set(Math.cos(a) * 0.28, 3.1, Math.sin(a) * 0.28);
      leg.rotation.z = Math.cos(a) * 0.08;
      leg.rotation.x = -Math.sin(a) * 0.08;
      leg.castShadow = true;
      g.add(leg);
    }
    for (let h = 0.6; h < 6.0; h += 0.85) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 6, 12), legMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = h;
      g.add(ring);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.9), legMat);
    head.position.y = 6.25;
    g.add(head);
    // 雷达天线
    const dishGroup = new THREE.Group();
    dishGroup.position.set(0, 6.75, 0);
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.2),
      this.mats.metalLight
    );
    dish.scale.set(1, 0.45, 1);
    dish.rotation.x = -0.7;
    dish.position.y = 0.15;
    dish.castShadow = true;
    dishGroup.add(dish);
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 6), legMat);
    feed.rotation.x = 0.7;
    feed.position.set(0, 0.42, 0.22);
    dishGroup.add(feed);
    g.add(dishGroup);
    // 航标灯
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.mats.beacon);
    beacon.position.y = 7.55;
    g.add(beacon);
    const beaconGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._glowTex || (this._glowTex = makeGlowTexture('255,80,60')), color: 0xff5a3c, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
    beaconGlow.scale.set(1.8, 1.8, 1);
    beaconGlow.position.y = 7.55;
    g.add(beaconGlow);
    this.group.add(g);
    this._addCollider(x - 0.35, x + 0.35, z - 0.35, z + 0.35, baseY, baseY + 7.5, { tag: 'mast' });
    this.animated.push({ type: 'radar', obj: dishGroup, beacon, glow: beaconGlow });
  }

  // ================= 训练场通道 =================
  _buildTrainingLane() {
    // 两侧矮墙
    this._solidBox({ x: -15.3, z: 53, w: 0.5, d: 44, h: 0.95, y: 0, mat: this.mats.concrete, walkable: true, tag: 'lowwall' });
    this._solidBox({ x: 15.3, z: 53, w: 0.5, d: 44, h: 0.95, y: 0, mat: this.mats.concrete, walkable: true, tag: 'lowwall' });
    for (const x of [-15.3, 15.3]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 44), this.mats.hazard);
      cap.position.set(x, 0.99, 53);
      this.group.add(cap);
    }
    // 尽头挡弹墙
    this._solidBox({ x: 0, z: 29.9, w: 31.2, d: 0.7, h: 4.8, y: 0, mat: this.mats.concreteDark, tag: 'backstop' });
    const band = new THREE.Mesh(new THREE.BoxGeometry(31.2, 0.5, 0.78), this.mats.hazard);
    band.position.set(0, 0.55, 30.25);
    this.group.add(band);
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('BLACKHAVEN 靶场', 'FIRING RANGE · 10M — 33M', { bg: '#14171c', fg: '#f2ede3', accent: '#ffb24a', width: 1024, height: 200 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.1), signMat);
    sign.position.set(0, 3.0, 30.3);
    this.group.add(sign);

    // 地面距离标识
    const marks = [
      ['10M', 10.4, 61.5], ['15M', -10.4, 56], ['19M', 10.4, 52], ['23M', -10.4, 48],
      ['27M', 10.4, 44], ['33M', -10.4, 38.5],
    ];
    for (const [label, x, z] of marks) {
      const mat = new THREE.MeshBasicMaterial({ map: makeRangeMarkerTexture(label), transparent: true, depthWrite: false, toneMapped: false });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), mat);
      p.rotation.x = -Math.PI / 2;
      p.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      p.position.set(x, 0.03, z);
      p.renderOrder = 2;
      this.group.add(p);
    }
    // 靶场两侧的补给箱与长凳
    this._addCrate(-11.8, 40, 1.3, 1.3, 0, 'metal');
    this._addCrate(11.8, 63, 1.2, 1.2, 0, 'wood');
    this._addCrate(-11.6, 67, 1.1, 1.1, 0, 'wood');
    this._solidBox({ x: 9.6, z: 72, w: 1.0, d: 3.4, h: 0.86, y: 0, mat: this.mats.metalDark, walkable: true, tag: 'table' });
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.42), this.mats.crateMetal);
    ammoBox.position.set(9.6, 1.03, 71.4);
    ammoBox.castShadow = true;
    this.group.add(ammoBox);
    const ammoBox2 = ammoBox.clone();
    ammoBox2.position.set(9.6, 1.03, 72.5);
    ammoBox2.rotation.y = 0.25;
    this.group.add(ammoBox2);
    // 靶位底座标记
    for (const z of [60.5, 52, 44, 38.5]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.7), this.mats.hazard);
      base.position.set(0, 0.025, z);
      this.group.add(base);
    }
  }

  // ================= A 仓 =================
  _buildWarehouseA() {
    const m = this.mats.concrete;
    const H = 6.4;
    const x0 = -59, x1 = -29, z0 = -53, z1 = -31;
    // 南墙（留 8.6m 门洞）
    this._wall(-53.15, z1, 11.7, 0.6, H, 0, m, 'wall');
    this._wall(-33.85, z1, 9.7, 0.6, H, 0, m, 'wall');
    // 北墙（留 6.6m 门洞）
    this._wall(-54.65, z0, 8.7, 0.6, H, 0, m, 'wall');
    this._wall(-36.35, z0, 14.7, 0.6, H, 0, m, 'wall');
    // 西墙
    this._wall(x0, -42, 0.6, 22.6, H, 0, m, 'wall');
    // 东墙（留 8.6m 门洞）
    this._wall(x1, -49.15, 0.6, 7.7, H, 0, m, 'wall');
    this._wall(x1, -33.85, 0.6, 5.7, H, 0, m, 'wall');
    // 屋顶
    this._solidBox({ x: -44, z: -42, w: 30.6, d: 22.6, h: 0.38, y: H + 0.19, mat: this.mats.roof, cast: true, receive: true, walkable: false, tag: 'roof' });
    for (let bx = -55; bx <= -33; bx += 5.5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 22), this.mats.roofTrim);
      beam.position.set(bx, H - 0.18, -42);
      this.group.add(beam);
    }
    // 屋顶采光板
    for (const sx of [-51, -44, -37]) {
      const sky = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.06, 1.8), this.mats.lampCool);
      sky.position.set(sx, H + 0.42, -42);
      this.group.add(sky);
    }
    // 室内灯
    for (const lx of [-50, -37]) {
      const pl = new THREE.PointLight(0xffc68c, 28, 20, 2);
      pl.position.set(lx, 4.8, -42);
      this.group.add(pl);
      this.pointLights.push(pl);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.18), this.mats.lamp);
      tube.position.set(lx, 5.9, -42);
      this.group.add(tube);
    }
    // 室内掩体
    this._addBarrier(-44, -42.5, 0);
    this._addCrate(-55.2, -34.2, 1.5, 1.5, 0, 'wood');
    this._addCrate(-55.2, -34.2, 1.4, 1.4, 1.5, 'metal');
    this._addCrate(-33, -49.5, 1.5, 1.5, 0, 'metal');
    this._addCrate(-33, -49.5, 1.3, 1.3, 1.5, 'wood');
    this._addCrate(-51.5, -49.2, 1.4, 1.4, 0, 'wood');
    this._addCrate(-36.5, -34.5, 1.2, 1.2, 0, 'metal');
    this._addBarrel(-31, -33.2);
    this._addBarrel(-56.8, -32.8);
    this._addBarrel(-56.8, -49.8);
    // 货架
    this._solidBox({ x: -57.2, z: -42, w: 1.4, d: 7.5, h: 3.4, y: 0, mat: this.mats.metalDark, tag: 'shelf' });
    this._solidBox({ x: -31.0, z: -41, w: 1.2, d: 5.5, h: 2.8, y: 0, mat: this.mats.metalDark, tag: 'shelf' });
    for (let i = 0; i < 4; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 1.2), i % 2 ? this.mats.crateWood : this.mats.crateMetal);
      box.position.set(-57.2, 0.55 + (i % 2) * 1.15, -45 + i * 1.7);
      box.castShadow = true;
      this.group.add(box);
    }
    // 门头招牌
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('A 仓', 'WAREHOUSE A · 仓储区', { bg: '#15181d', fg: '#f4efe6', accent: '#ff9d3c', width: 640, height: 200 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.25), signMat);
    sign.position.set(-43, 5.0, z1 + 0.34);
    this.group.add(sign);

    // 仓外掩体
    this._addCrate(-50.5, -27.2, 1.4, 1.4, 0, 'wood');
    this._addCrate(-36.2, -27.4, 1.3, 1.3, 0, 'metal');
    this._addBarrier(-43, -24.2, 0);
    this._addContainer(-66, -38, Math.PI / 2, 'rust');
    this._addContainer(-24, -44, Math.PI / 2, 'teal');
    this._addBarrel(-60.5, -28.5);
    this._addBarrel(-28.6, -36.8);
  }

  // ================= 东北集装箱迷阵 =================
  _buildContainerYard() {
    const c = (x, z, rot, color, stack = 0) => this._addContainer(x, z, rot, color, stack);
    c(30, -60, 0, 'teal');
    c(42, -62, 0, 'rust');
    c(42, -62, 0, 'blue', 1);
    c(54, -62, 0, 'sand');
    c(66, -60, Math.PI / 2, 'blue');
    c(34, -50, Math.PI / 2, 'olive');
    c(48, -50, 0, 'orange');
    c(61, -48, Math.PI / 2, 'teal');
    c(27, -40, Math.PI / 2, 'rust');
    c(41, -39, 0, 'sand');
    c(54, -37, Math.PI / 2, 'orange');
    c(67, -36, 0, 'blue');
    c(34, -28, 0, 'teal');
    c(50, -25, 0, 'rust');
    c(64, -24, Math.PI / 2, 'sand');
    c(24, -22, 0, 'olive');
    // 中央伏击口袋掩体
    this._addCrate(48, -44, 1.3, 1.3, 0, 'metal');
    this._addCrate(48.2, -44.1, 1.1, 1.1, 1.3, 'wood');
    this._addBarrel(50.6, -45.4);
    this._addBarrel(51.0, -44.2);
    // 通道掩体
    this._addSandbags(44, -55.8, 0, 2.8);
    this._addSandbags(57, -42.2, 0, 2.8);
    this._addBarrier(30, -34.5, 0);
    this._addBarrier(58, -55.2, 0);
    this._addCrate(39.2, -45.2, 1.25, 1.25, 0, 'wood');
    this._addCrate(60.2, -31.4, 1.3, 1.3, 0, 'metal');
    this._addCrate(22.2, -31.0, 1.2, 1.2, 0, 'wood');
    this._addBarrel(56.5, -45.2);
    this._addBarrel(30.2, -55.5);
    // 堆场招牌
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('C 区 · 集装箱堆场', 'CONTAINER YARD // 伏击与绕后', { bg: '#15181d', fg: '#f4efe6', accent: '#45d6ff', width: 900, height: 180 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.7), signMat);
    sign.position.set(42, 5.9, -59.2);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
  }

  // ================= 西南罐区 =================
  _buildTankFarm() {
    this._addTank(-52, 26, 4.2, 6.6, this.mats.tankCream);
    this._addTank(-38, 20, 3.2, 5.4, this.mats.tankGreen);
    this._addTank(-62, 42, 3.6, 6.0, this.mats.tankGray);
    // 发电机与管线
    this._solidBox({ x: -60, z: 15.5, w: 2.8, d: 1.8, h: 1.5, y: 0, mat: this.mats.metalDark, walkable: true, tag: 'generator' });
    const genTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 1.3), this.mats.metalMid);
    genTop.position.set(-60, 1.58, 15.5);
    this.group.add(genTop);
    // 架空管线
    const pipeMat = this.mats.steelRust;
    for (const [y, z] of [[4.6, 31.5], [4.15, 32.3], [5.2, 16.8]]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 42, 10), pipeMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-46, y, z);
      pipe.castShadow = true;
      this.group.add(pipe);
    }
    for (const px of [-64, -46, -28]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.6, 0.22), this.mats.metalDark);
      post.position.set(px, 2.3, 32.0);
      this.group.add(post);
    }
    // 掩体
    this._addBarrier(-46, 35.2, 0);
    this._addBarrier(-33.8, 34, Math.PI / 2);
    this._addBarrier(-56, 19.6, 0);
    this._addSandbags(-44, 14.8, 0, 2.8);
    this._addSandbags(-56, 36.4, 0, 2.8);
    this._addCrate(-67, 32, 1.45, 1.45, 0, 'metal');
    this._addCrate(-67, 32, 1.3, 1.3, 1.45, 'wood');
    this._addCrate(-30, 27.6, 1.3, 1.3, 0, 'wood');
    this._addCrate(-46, 44.4, 1.2, 1.2, 0, 'metal');
    this._addCrate(-69, 51, 1.25, 1.25, 0, 'wood');
    this._addContainer(-29, 48.5, Math.PI / 2, 'olive');
    this._addBarrel(-34, 15.4);
    this._addBarrel(-35.2, 15.9);
    this._addBarrel(-64.5, 20.6);
    this._addBarrel(-48.5, 42.0);
    // 罐区招牌
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('D 区 · 储罐区', 'TANK FARM // 高风险高回报', { bg: '#15181d', fg: '#f4efe6', accent: '#ffb24a', width: 760, height: 170 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.6), signMat);
    sign.position.set(-52, 5.3, 21.7);
    this.group.add(sign);
  }

  // ================= B 维修站 =================
  _buildRepairDepot() {
    const m = this.mats.concrete;
    const H = 4.4;
    const x0 = 38, x1 = 58, z0 = 47, z1 = 61;
    // 南墙（8m 门洞）
    this._wall(41, z1, 6, 0.55, H, 0, m, 'wall');
    this._wall(55, z1, 6, 0.55, H, 0, m, 'wall');
    // 北墙
    this._wall(48, z0, 20.55, 0.55, H, 0, m, 'wall');
    // 东墙
    this._wall(x1, 54, 0.55, 14.55, H, 0, m, 'wall');
    // 西墙（留 6m 门洞）
    this._wall(x0, 49, 0.55, 4, H, 0, m, 'wall');
    this._wall(x0, 59, 0.55, 4, H, 0, m, 'wall');
    // 屋顶
    this._solidBox({ x: 48, z: 54, w: 20.55, d: 14.55, h: 0.32, y: H + 0.16, mat: this.mats.roof, walkable: false, tag: 'roof' });
    for (let bx = 42; bx <= 54; bx += 6) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 14), this.mats.roofTrim);
      beam.position.set(bx, H - 0.15, 54);
      this.group.add(beam);
    }
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.06, 1.6), this.mats.lampCool);
    skylight.position.set(48, H + 0.36, 54);
    this.group.add(skylight);
    const pl = new THREE.PointLight(0xffcb94, 22, 17, 2);
    pl.position.set(48, 3.3, 54);
    this.group.add(pl);
    this.pointLights.push(pl);
    // 室内
    this._addBarrier(48, 54.6, 0);
    this._addCrate(41.2, 59.4, 1.4, 1.4, 0, 'wood');
    this._addCrate(55.0, 49.3, 1.35, 1.35, 0, 'metal');
    this._solidBox({ x: 56.6, z: 54.2, w: 1.3, d: 6.2, h: 1.0, y: 0, mat: this.mats.metalDark, walkable: true, tag: 'bench' });
    for (let i = 0; i < 3; i++) {
      const tool = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.8), i === 1 ? this.mats.crateWood : this.mats.metalMid);
      tool.position.set(56.4, 1.13, 52.2 + i * 1.9);
      this.group.add(tool);
    }
    this._addBarrel(40.2, 49.2);
    this._addBarrel(56.2, 58.8);
    // 招牌
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('B 维修站', 'MOTOR POOL B · 车辆维修', { bg: '#15181d', fg: '#f4efe6', accent: '#9be564', width: 640, height: 190 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.0), signMat);
    sign.position.set(48, 3.85, z1 + 0.32);
    this.group.add(sign);

    // 室外
    this._addSandbags(48, 65.6, 0, 2.8);
    this._addBarrier(35.6, 65.2, 0);
    this._addCrate(62.2, 44.2, 1.3, 1.3, 0, 'metal');
    this._addCrate(40.4, 44.0, 1.25, 1.25, 0, 'wood');
    this._addCrate(25.6, 56.2, 1.35, 1.35, 0, 'metal');
    this._addCrate(25.6, 56.2, 1.2, 1.2, 1.35, 'wood');
    this._addContainer(68, 66, 0, 'teal');
    this._addContainer(70, 40, Math.PI / 2, 'rust');
    this._addContainer(28, 68, 0, 'blue');
    this._addContainer(30, 34, Math.PI / 2, 'sand');
    this._addBarrel(60.5, 62.2);
    this._addBarrel(61.4, 62.6);
  }

  // ================= 东西两侧通道掩体 =================
  _buildLanes() {
    // 西侧
    this._addContainer(-70, -14, Math.PI / 2, 'blue');
    this._addContainer(-68, 4, 0, 'rust');
    this._addContainer(-52, -18, 0, 'teal');
    this._addContainer(-34, -16, Math.PI / 2, 'sand');
    this._addContainer(-24, 8, Math.PI / 2, 'olive');
    this._addBarrier(-44, 2, 0);
    this._addBarrier(-28, -6, Math.PI / 2);
    this._addBarrier(-62, -4, 0);
    this._addBarrier(-56, 10, 0);
    this._addBarrier(-24, -21, 0);
    this._addSandbags(-40, 8.2, 0, 2.8);
    this._addSandbags(-64, -24.5, 0, 2.8);
    this._addSandbags(-50, -8.5, 0, 2.8);
    this._addCrate(-58.2, -10, 1.4, 1.4, 0, 'wood');
    this._addCrate(-58.2, -10, 1.25, 1.25, 1.4, 'metal');
    this._addCrate(-36, 4, 1.25, 1.25, 0, 'metal');
    this._addCrate(-73, -4, 1.2, 1.2, 0, 'wood');
    this._addBarrel(-46.5, -10.2);
    this._addBarrel(-62.5, 8.8);

    // 东侧
    this._addContainer(30, 2, Math.PI / 2, 'teal');
    this._addContainer(48, 12, 0, 'rust');
    this._addContainer(66, 0, Math.PI / 2, 'sand');
    this._addContainer(72, 18, 0, 'blue');
    this._addContainer(26, 20, 0, 'olive');
    this._addBarrier(40, -12, 0);
    this._addBarrier(58, 6, Math.PI / 2);
    this._addBarrier(36, 16, 0);
    this._addBarrier(58, 24, 0);
    this._addSandbags(44, 20, 0, 2.8);
    this._addSandbags(62, -10, 0, 2.8);
    this._addSandbags(73, 9.5, Math.PI / 2, 2.8);
    this._addCrate(52, 1, 1.4, 1.4, 0, 'wood');
    this._addCrate(52, 1, 1.25, 1.25, 1.4, 'metal');
    this._addCrate(36, 8.4, 1.25, 1.25, 0, 'metal');
    this._addCrate(62, 16.2, 1.2, 1.2, 0, 'wood');
    this._addCrate(24, -10.5, 1.2, 1.2, 0, 'metal');
    this._addBarrel(46.5, 3.8);
    this._addBarrel(67.2, 11.0);

    // 北侧边路
    this._addBarrier(-10, -68, 0);
    this._addBarrier(6, -66, Math.PI / 2);
    this._addSandbags(-2, -72, 0, 2.8);
    this._addCrate(-72, -70, 1.4, 1.4, 0, 'metal');
    this._addCrate(-70, -68.6, 1.2, 1.2, 0, 'wood');
    this._addContainer(-14, -72, 0, 'olive');
    this._addBarrier(28, -72, 0);
    this._addSandbags(52, -74, 0, 2.8);
    this._addBarrel(16, -70.5);
    this._addCrate(74, -64, 1.3, 1.3, 0, 'metal');
    // 南侧（训练通道之外）
    this._addBarrier(-24, 62, Math.PI / 2);
    this._addSandbags(-34, 74, 0, 2.8);
    this._addCrate(-74, 72, 1.3, 1.3, 0, 'metal');
    this._addCrate(74, 72, 1.3, 1.3, 0, 'wood');
  }

  // ================= 新增建筑：C 区检查站 =================
  _buildCheckpoint() {
    const m = this.mats.concrete;
    const H = 4.2;
    const x0 = 19.5, x1 = 31.5, z0 = 41.5, z1 = 49.5;
    // 南墙留 4m 门洞（x 23.5..27.5）
    this._wall(21.5, z1, 4.0, 0.55, H, 0, m, 'wall');
    this._wall(29.5, z1, 4.0, 0.55, H, 0, m, 'wall');
    // 北 / 西 / 东墙
    this._wall(25.5, z0, 12.55, 0.55, H, 0, m, 'wall');
    this._wall(x0, 45.5, 0.55, 8.55, H, 0, m, 'wall');
    this._wall(x1, 45.5, 0.55, 8.55, H, 0, m, 'wall');
    // 屋顶
    this._solidBox({ x: 25.5, z: 45.5, w: 12.55, d: 8.55, h: 0.32, y: H + 0.16, mat: this.mats.roof, walkable: false, tag: 'roof' });
    for (let bx = 21.5; bx <= 29.5; bx += 4) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 8.2), this.mats.roofTrim);
      beam.position.set(bx, H - 0.15, 45.5);
      this.group.add(beam);
    }
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 1.4), this.mats.lampCool);
    skylight.position.set(25.5, H + 0.36, 45.5);
    this.group.add(skylight);
    const pl = new THREE.PointLight(0xffcb94, 20, 15, 2);
    pl.position.set(25.5, 3.2, 45.5);
    this.group.add(pl);
    this.pointLights.push(pl);
    // 室内掩体与办公台
    this._addBarrier(25.5, 46.2, 0);
    this._addCrate(21.6, 43.6, 1.35, 1.35, 0, 'metal');
    this._addCrate(30.2, 43.4, 1.2, 1.2, 0, 'wood');
    this._addBarrel(30.4, 47.8);
    this._solidBox({ x: 30.5, z: 45.8, w: 0.9, d: 3.0, h: 0.95, y: 0, mat: this.mats.metalDark, walkable: true, tag: 'table' });
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.72), this.mats.glass);
    monitor.position.set(30.5, 1.22, 45.4);
    this.group.add(monitor);
    // 门头招牌
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('C 区 · 检查站', 'CHECKPOINT C // 通行核验', { bg: '#15181d', fg: '#f4efe6', accent: '#ffb24a', width: 760, height: 190 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.65), signMat);
    sign.position.set(25.5, 3.35, z1 + 0.31);
    this.group.add(sign);
    // 室外掩体
    this._addCrate(17.2, 47.6, 1.4, 1.4, 0, 'wood');
    this._addCrate(17.2, 47.6, 1.2, 1.2, 1.4, 'metal');
    this._addBarrier(25.5, 53.0, 0);
    this._addSandbags(25.8, 38.6, 0, 2.8);
    this._addCrate(34.2, 42.6, 1.3, 1.3, 0, 'metal');
    this._addBarrel(33.0, 50.8);
    this._addBarrel(33.4, 51.9);
  }

  // ================= 新增建筑：北岗哨（平顶可攀爬） =================
  _buildNorthPost() {
    const x = -18, z = -53;
    this._solidBox({ x, z, w: 12, d: 6, h: 3.8, y: 0, mat: this.mats.concrete, walkable: true, tag: 'building' });
    // 屋顶压边与设备
    const trim = new THREE.Mesh(new THREE.BoxGeometry(12.3, 0.18, 6.3), this.mats.roofTrim);
    trim.position.set(x, 3.86, z);
    this.group.add(trim);
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.3), this.mats.metalMid);
    ac.position.set(x - 3.6, 4.4, z - 1.0);
    ac.castShadow = true;
    this.group.add(ac);
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.8, 12), this.mats.metalDark);
    vent.position.set(x + 3.8, 4.35, z + 1.2);
    this.group.add(vent);
    // 四面窗与门
    const winMat = this.mats.glass;
    for (const wx of [-3.4, 0, 3.4]) {
      for (const sz of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.08), winMat);
        win.position.set(x + wx, 2.3, z + sz * 3.03);
        this.group.add(win);
      }
    }
    for (const wz of [-1.3, 1.3]) {
      for (const sx of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 1.5), winMat);
        win.position.set(x + sx * 6.03, 2.3, z + wz);
        this.group.add(win);
      }
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.3, 0.1), this.mats.metalDark);
    door.position.set(x + 1.6, 1.15, z + 3.04);
    this.group.add(door);
    // 屋顶警示灯
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), this.mats.beacon);
    beacon.position.set(x - 5.5, 4.15, z + 2.5);
    this.group.add(beacon);
    // 招牌（朝南）
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('北岗哨', 'NORTH POST · 屋顶可攀爬', { bg: '#15181d', fg: '#f4efe6', accent: '#45d6ff', width: 640, height: 190 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.6), signMat);
    sign.position.set(x, 3.35, z + 3.06);
    this.group.add(sign);
    // 攀爬木箱（贴东墙）
    this._addCrate(-11.25, z, 1.4, 1.4, 0, 'wood');
    this._addCrate(-11.25, z, 1.3, 1.3, 1.4, 'metal');
    // 周边掩体
    this._addSandbags(-8.0, -50.6, 0, 2.8);
    this._addBarrel(-10.6, -49.6);
  }

  // ================= 新增建筑：D 区泵房 =================
  _buildPumpHouse() {
    const m = this.mats.concrete;
    const H = 4.6;
    const x0 = -59, x1 = -45, z0 = 62, z1 = 70;
    // 北墙留 3.5m 门洞（x -52.5..-49）
    this._wall(-55.75, z0, 6.5, 0.55, H, 0, m, 'wall');
    this._wall(-47.0, z0, 4.0, 0.55, H, 0, m, 'wall');
    // 南 / 西 / 东墙
    this._wall(-52, z1, 14.55, 0.55, H, 0, m, 'wall');
    this._wall(x0, 66, 0.55, 8.55, H, 0, m, 'wall');
    this._wall(x1, 66, 0.55, 8.55, H, 0, m, 'wall');
    // 屋顶
    this._solidBox({ x: -52, z: 66, w: 14.55, d: 8.55, h: 0.32, y: H + 0.16, mat: this.mats.roof, walkable: false, tag: 'roof' });
    for (let bx = -57; bx <= -47; bx += 5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 8.2), this.mats.roofTrim);
      beam.position.set(bx, H - 0.15, 66);
      this.group.add(beam);
    }
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.06, 1.5), this.mats.lampCool);
    skylight.position.set(-52, H + 0.36, 66);
    this.group.add(skylight);
    const pl = new THREE.PointLight(0xffcb94, 22, 16, 2);
    pl.position.set(-52, 3.4, 66);
    this.group.add(pl);
    this.pointLights.push(pl);
    // 室内水泵机组
    this._solidBox({ x: -55.2, z: 67.2, w: 2.4, d: 1.7, h: 1.5, y: 0, mat: this.mats.metalDark, walkable: true, tag: 'generator' });
    const pumpTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.18, 1.2), this.mats.metalMid);
    pumpTop.position.set(-55.2, 1.58, 67.2);
    this.group.add(pumpTop);
    for (const [px, pz] of [[-53.6, 67.2], [-56.6, 64.2]]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.6, 12), this.mats.steelRust);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(px, 0.9, pz);
      pipe.castShadow = true;
      this.group.add(pipe);
    }
    this._addCrate(-47.2, 68.2, 1.3, 1.3, 0, 'metal');
    this._addBarrel(-46.2, 63.6);
    this._addBarrier(-52, 66.8, Math.PI / 2);
    // 室外管线通向罐区（贴北墙外侧接入墙体，不挡门洞）
    for (const [px, py] of [[-47.6, 0.75], [-48.2, 1.2]]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 12, 10), this.mats.steelRust);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, py, 56.4);
      pipe.castShadow = true;
      this.group.add(pipe);
    }
    // 招牌（朝北）
    const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('D 区 · 泵房', 'PUMP HOUSE D // 储罐区配套', { bg: '#15181d', fg: '#f4efe6', accent: '#9be564', width: 640, height: 190 }), toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.7), signMat);
    sign.position.set(-52, 3.55, z0 - 0.31);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
    // 周边掩体
    this._addCrate(-43.2, 63.2, 1.35, 1.35, 0, 'metal');
    this._addCrate(-43.2, 63.2, 1.2, 1.2, 1.35, 'wood');
    this._addBarrier(-52, 73.6, 0);
    this._addBarrel(-45.4, 71.6);
    this._addBarrel(-44.6, 71.2);
    this._addSandbags(-63.5, 70.5, 0, 2.8);
  }

  // ================= 新增障碍物：货运卡车与补充掩体 =================
  _addTruck(x, z, rot = 0, color = 'olive') {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    const bodyMat = this.mats.container[color] || this.mats.container.olive;
    // 底盘
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 2.0), this.mats.metalDark);
    chassis.position.set(0, 0.72, 0);
    chassis.castShadow = true;
    g.add(chassis);
    // 货厢
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.75, 2.3), bodyMat);
    cargo.position.set(-1.05, 1.67, 0);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    g.add(cargo);
    const cargoTop = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.1, 2.4), this.mats.roofTrim);
    cargoTop.position.set(-1.05, 2.57, 0);
    g.add(cargoTop);
    for (const rx of [-2.5, -1.05, 0.4]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.7, 2.36), this.mats.roofTrim);
      rib.position.set(rx, 1.67, 0);
      g.add(rib);
    }
    // 驾驶室
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.55, 2.15), this.mats.metalMid);
    cab.position.set(1.85, 1.55, 0);
    cab.castShadow = true;
    g.add(cab);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 1.78), this.mats.glass);
    windshield.position.set(2.78, 1.85, 0);
    g.add(windshield);
    for (const sz of [-1, 1]) {
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.52, 0.06), this.mats.glass);
      sideWin.position.set(1.9, 1.9, sz * 1.1);
      g.add(sideWin);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.32), this.mats.lamp);
      lamp.position.set(2.8, 1.05, sz * 0.72);
      g.add(lamp);
    }
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 2.25), this.mats.metalDark);
    bumper.position.set(2.86, 0.74, 0);
    g.add(bumper);
    // 车轮
    const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 14);
    wheelGeo.rotateX(Math.PI / 2);
    for (const wx of [-1.9, 1.85]) {
      for (const wz of [-1.05, 1.05]) {
        const wheel = new THREE.Mesh(wheelGeo, this.mats.metalDark);
        wheel.position.set(wx, 0.46, wz);
        wheel.castShadow = true;
        g.add(wheel);
      }
    }
    this.group.add(g);
    const swapped = Math.abs(Math.sin(rot)) > 0.7;
    const w = swapped ? 2.4 : 6.0;
    const d = swapped ? 6.0 : 2.4;
    this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, 2.6, { walkable: true, tag: 'truck' });
  }

  _buildExtraCover() {
    // 三辆废弃货运卡车（车顶可攀爬）
    this._addTruck(-21, 28, Math.PI / 2, 'olive');
    this._addTruck(18.5, -10, Math.PI / 2, 'rust');
    this._addTruck(2, -34, 0, 'sand');
    // 北侧补充掩体
    this._addCrate(8.0, -60.0, 1.35, 1.35, 0, 'metal');
    this._addCrate(8.0, -60.0, 1.2, 1.2, 1.35, 'wood');
    this._addBarrel(10.2, -58.6);
    this._addBarrier(-5.0, -60.5, 0);
    this._addSandbags(14.0, -66.0, 0, 2.8);
    // 西侧 / 西南补充掩体
    this._addCrate(-20.0, 38.5, 1.3, 1.3, 0, 'wood');
    this._addBarrel(-18.4, 39.6);
    this._addSandbags(-24.5, 34.0, 0, 2.8);
    // 东侧 / 南侧补充掩体
    this._addBarrier(21.0, 36.2, Math.PI / 2);
    this._addCrate(34.4, 67.6, 1.3, 1.3, 0, 'wood');
    this._addBarrel(36.2, 69.6);
  }

  _buildPolesAndMast() {
    const poles = [
      [-19, 20], [19, 20], [-19, -20], [19, -20], [-66, -54], [14, -64], [74, 52], [-70, 62], [48, 28], [-30, 58],
    ];
    for (const [x, z] of poles) {
      this._addLightPole(x, z);
    }
  }

  _addLightPole(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.14, 7.6, 8), this.mats.pole);
    pole.position.y = 3.8;
    pole.castShadow = true;
    g.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.35, 8), this.mats.concreteDark);
    base.position.y = 0.17;
    g.add(base);
    // 灯臂朝向地图中心
    const ang = Math.atan2(-x, -z);
    const arm = new THREE.Group();
    arm.rotation.y = ang;
    arm.position.y = 7.4;
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.5), this.mats.pole);
    armMesh.position.z = 0.65;
    arm.add(armMesh);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.13, 0.34), this.mats.lamp);
    lamp.position.set(0, -0.1, 1.35);
    arm.add(lamp);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._glowTexWarm || (this._glowTexWarm = makeGlowTexture('255,205,140')), color: 0xffd9a0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(3.0, 3.0, 1);
    glow.position.set(0, -0.15, 1.35);
    arm.add(glow);
    g.add(arm);
    this.group.add(g);
    this._addCollider(x - 0.18, x + 0.18, z - 0.18, z + 0.18, 0, 7.6, { tag: 'pole' });
  }

  _buildSigns() {
    // 中央平台正面标语
    const mat = new THREE.MeshBasicMaterial({ map: makeBannerTexture('BLACKHAVEN', '黑港行动 · 战术训练基地', '#ff9d3c'), toneMapped: false });
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.0), mat);
    s1.position.set(0, 1.55, 7.04);
    this.group.add(s1);
    const s2 = s1.clone();
    s2.position.set(0, 1.55, -7.04);
    s2.rotation.y = Math.PI;
    this.group.add(s2);
    // 中央平台顶部角旗
    const flagMat = new THREE.MeshStandardMaterial({ map: makeBannerTexture('BH-01', 'SECURE ZONE', '#45d6ff'), side: THREE.DoubleSide, roughness: 0.85 });
    for (const [fx, fz] of [[-6.5, -6.5], [6.5, 6.5]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 4.2, 6), this.mats.pole);
      pole.position.set(fx, 5.1, fz);
      this.group.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.75), flagMat);
      flag.position.set(fx + 0.86, 6.65, fz);
      this.group.add(flag);
    }
  }

  _buildSkyline() {
    const mats = [this.mats.skylineA, this.mats.skylineB, this.mats.skylineC];
    const rng = (() => { let s = 12345; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    for (let i = 0; i < 46; i++) {
      const ang = (i / 46) * Math.PI * 2 + rng() * 0.12;
      const r = 118 + rng() * 58;
      const w = 8 + rng() * 20;
      const d = 8 + rng() * 20;
      const h = 6 + rng() * 22;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[i % 3]);
      mesh.position.set(Math.cos(ang) * r, h / 2 - 0.1, Math.sin(ang) * r);
      mesh.rotation.y = rng() * Math.PI;
      this.group.add(mesh);
    }
    // 远处港口起重机剪影
    const craneMat = this.mats.skylineB;
    for (const [cx, cz, rot] of [[-120, -55, 0.4], [96, -120, -0.5], [135, 40, 1.2]]) {
      const g = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 32, 3.2), craneMat);
      tower.position.y = 16;
      g.add(tower);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(34, 2.0, 2.2), craneMat);
      jib.position.set(9, 31, 0);
      g.add(jib);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 4), craneMat);
      counter.position.set(-10, 29.5, 0);
      g.add(counter);
      const cable = new THREE.Mesh(new THREE.BoxGeometry(0.25, 14, 0.25), craneMat);
      cable.position.set(22, 23, 0);
      g.add(cable);
      g.position.set(cx, 0, cz);
      g.rotation.y = rot;
      this.group.add(g);
    }
    // 远处水塔
    const wt = new THREE.Group();
    const wtMat = this.mats.skylineC;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 26, 8), wtMat);
    stem.position.y = 13;
    wt.add(stem);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(5.5, 12, 8), wtMat);
    ball.position.y = 29;
    wt.add(ball);
    wt.position.set(-105, 0, 92);
    this.group.add(wt);
  }

  _buildDust() {
    const N = 420;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 78;
      pos[i * 3 + 1] = 0.4 + Math.random() * 11;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * 78;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: makeGlowTexture('255,220,180'),
      color: 0xffd9b0,
      size: 0.16,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    this.dust = points;
    this.group.add(points);
  }

  // ================= 基础构件 =================
  _addCollider(minX, maxX, minZ, maxZ, minY, maxY, { walkable = false, blocksMovement = true, blocksBullets = true, tag = '' } = {}) {
    const c = { minX, maxX, minY, maxY, minZ, maxZ, walkable, blocksMovement, blocksBullets, tag };
    this.colliders.push(c);
    return c;
  }

  _wall(x, z, w, d, h, y, mat, tag = 'wall') {
    return this._solidBox({ x, z, w, d, h, y, mat, walkable: false, tag });
  }

  _solidBox({ x, z, w, d, h, y = 0, mat, collider = true, walkable = false, tag = 'solid', cast = true, receive = true, blocksBullets = true, blocksMovement = true }) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    this.group.add(mesh);
    if (collider) {
      this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h, { walkable, blocksMovement, blocksBullets, tag });
    }
    return mesh;
  }

  _addContainer(x, z, rot = 0, color = 'teal', stack = 0) {
    const swapped = Math.abs(Math.sin(rot)) > 0.7;
    const w = swapped ? 2.6 : 6.1;
    const d = swapped ? 6.1 : 2.6;
    const h = 2.6;
    const y = stack * h;
    const mat = this.mats.container[color] || this.mats.container.gray;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    // 顶部边框，增加立体感
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.1, d + 0.08), this.mats.roofTrim);
    trim.position.set(x, y + h - 0.03, z);
    this.group.add(trim);
    // 底部暗边
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.14, d + 0.06), this.mats.roofTrim);
    base.position.set(x, y + 0.07, z);
    this.group.add(base);
    this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h, { walkable: true, tag: 'container' });
    return mesh;
  }

  _addCrate(x, z, size = 1.3, h = size, y = 0, kind = 'wood') {
    const mat = kind === 'metal' ? this.mats.crateMetal : (Math.round(x + z) % 2 ? this.mats.crateWood : this.mats.crateWood2);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, h, size), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.rotation.y = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    // 金属包边
    const frameMat = this.mats.roofTrim;
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, h + 0.02, size + 0.02), frameMat);
      rail.position.set(x + sx * (size / 2 - 0.02), y + h / 2, z);
      this.group.add(rail);
    }
    this._addCollider(x - size / 2, x + size / 2, z - size / 2, z + size / 2, y, y + h, { walkable: true, tag: 'crate' });
    return mesh;
  }

  _addBarrier(x, z, rot = 0) {
    const len = 3.2;
    const swapped = Math.abs(Math.sin(rot)) > 0.7;
    const w = swapped ? 0.7 : len;
    const d = swapped ? len : 0.7;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.42, 0.68), this.mats.concrete);
    base.position.y = 0.21;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);
    const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.76, 0.36), this.mats.concrete);
    top.position.y = 0.78;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.38), this.mats.hazard);
    strip.position.y = 0.86;
    g.add(strip);
    // 两端警示牌
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.82, 0.44), this.mats.hazard);
      cap.position.set(sx * (len / 2 - 0.12), 0.76, 0);
      g.add(cap);
    }
    this.group.add(g);
    this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, 1.16, { walkable: true, tag: 'barrier' });
  }

  _addSandbags(x, z, rot = 0, len = 2.8, y = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rot;
    const geo = new THREE.CapsuleGeometry(0.21, 0.42, 4, 8);
    geo.rotateZ(Math.PI / 2);
    const mats = [this.mats.sandbag, this.mats.sandbag2, this.mats.sandbag3];
    const rows = [
      { n: 4, yy: 0.2, zz: 0.0 },
      { n: 3, yy: 0.53, zz: 0.03 },
      { n: 2, yy: 0.84, zz: -0.02 },
    ];
    let idx = 0;
    for (const row of rows) {
      const span = len / 4;
      for (let i = 0; i < row.n; i++) {
        const bag = new THREE.Mesh(geo, mats[idx % 3]);
        const bx = (i - (row.n - 1) / 2) * span * 1.02 + (row.zz * 2.5);
        bag.position.set(bx, row.yy, row.zz + (i % 2 ? 0.04 : -0.04));
        bag.scale.set(0.92, 0.82, 1.0);
        bag.rotation.y = (i % 2 ? 1 : -1) * 0.04;
        bag.castShadow = true;
        bag.receiveShadow = true;
        g.add(bag);
        idx++;
      }
    }
    this.group.add(g);
    const swapped = Math.abs(Math.sin(rot)) > 0.7;
    const w = swapped ? 0.72 : len;
    const d = swapped ? len : 0.72;
    this._addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + 1.0, { walkable: true, tag: 'sandbag' });
  }

  _addBarrel(x, z, y = 0) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.92, 14), this.mats.barrel);
    mesh.position.set(x, y + 0.46, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14), this.mats.roofTrim);
    lid.position.set(x, y + 0.93, z);
    this.group.add(lid);
    this._addCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3, y, y + 0.95, { walkable: false, tag: 'barrel' });
  }

  _addTank(x, z, r, h, mat) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.35, r + 0.45, 0.55, 24), this.mats.concreteDark);
    plinth.position.y = 0.275;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), mat);
    body.position.y = 0.55 + h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    dome.scale.y = 0.32;
    dome.position.y = 0.55 + h;
    dome.castShadow = true;
    g.add(dome);
    // 罐体箍带
    for (const t of [0.22, 0.55, 0.86]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.22, 28), this.mats.roofTrim);
      band.position.y = 0.55 + h * t;
      g.add(band);
    }
    // 警示环
    const hazard = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.055, r + 0.055, 0.55, 28), this.mats.hazard);
    hazard.position.y = 0.55 + h * 0.36;
    g.add(hazard);
    // 爬梯
    const ladder = new THREE.Group();
    for (const sx of [-0.22, 0.22]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, h + 0.4, 0.06), this.mats.metalDark);
      rail.position.set(sx, 0.55 + (h + 0.4) / 2, r + 0.09);
      ladder.add(rail);
    }
    for (let ly = 0.8; ly < h + 0.6; ly += 0.45) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.05), this.mats.metalDark);
      rung.position.set(0, 0.55 + ly, r + 0.09);
      ladder.add(rung);
    }
    g.add(ladder);
    // 顶部呼吸阀
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.6, 12), this.mats.metalDark);
    valve.position.y = 0.55 + h + r * 0.3 + 0.25;
    g.add(valve);
    this.group.add(g);
    const half = r * 0.92;
    this._addCollider(x - half, x + half, z - half, z + half, 0, 0.55 + h + 0.8, { walkable: false, tag: 'tank' });
  }

  // ================= 出生点、掩体点、导航 =================
  _defineSpawns() {
    const raw = [
      [-68, -68, 'bravo'], [-22, -70, 'bravo'], [10, -72, 'bravo'], [74, -72, 'bravo'],
      [75, 12.5, 'bravo'], [74, 30, 'bravo'], [62, 74, 'alpha'], [40, 76, 'alpha'],
      [-26, 74, 'alpha'], [-72, 56, 'alpha'], [-74, 12, 'alpha'], [-72, -30, 'bravo'],
      [-18, 16, 'bravo'], [20, 26, 'alpha'],
    ];
    this.spawnPoints = raw.map(([x, z, side], i) => ({
      id: i, x, z, side,
      lookX: 0, lookZ: 0,
    }));
  }

  _buildCoverPoints() {
    const pts = [];
    const limit = this.half - 4;
    for (const c of this.colliders) {
      if (!['container', 'barrier', 'crate', 'sandbag', 'tank', 'platform', 'wall', 'generator', 'shelf', 'table', 'bench', 'truck', 'building', 'd2crate', 'd2barrel'].includes(c.tag)) continue;
      const cx = (c.minX + c.maxX) / 2;
      const cz = (c.minZ + c.maxZ) / 2;
      const hw = (c.maxX - c.minX) / 2;
      const hd = (c.maxZ - c.minZ) / 2;
      if (hw > 9 && hd > 9) continue;
      const off = 1.35;
      const candidates = [
        [c.minX - off, cz], [c.maxX + off, cz], [cx, c.minZ - off], [cx, c.maxZ + off],
      ];
      for (const [px, pz] of candidates) {
        if (Math.abs(px) > limit || Math.abs(pz) > limit) continue;
        if (this.isFreeForBot(px, pz, 0.55)) {
          // 避免重复点
          if (!pts.some((p) => Math.hypot(p.x - px, p.z - pz) < 1.8)) {
            pts.push({ x: px, z: pz, h: c.maxY - c.minY });
          }
        }
      }
    }
    this.coverPoints = pts;
  }

  _buildNavGrid() {
    const N = this.navSize;
    const cell = this.navCell;
    const H = this.half;
    this.navBlocked.fill(0);
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const cx = -H + (ix + 0.5) * cell;
        const cz = -H + (iz + 0.5) * cell;
        let blocked = Math.abs(cx) > H - 3 || Math.abs(cz) > H - 3;
        if (!blocked) {
          for (const c of this.colliders) {
            if (!c.blocksMovement) continue;
            if (c.maxY < 0.5 || c.minY > 1.6) continue;
            if (cx > c.minX - 0.85 && cx < c.maxX + 0.85 && cz > c.minZ - 0.85 && cz < c.maxZ + 0.85) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked) {
          // 坡道区域对 Bot 视为不可通行
          for (const r of this.ramps) {
            if (cx > r.x0 - 0.7 && cx < r.x1 + 0.7 && cz > r.z0 - 0.7 && cz < r.z1 + 0.7) {
              blocked = true;
              break;
            }
          }
        }
        this.navBlocked[iz * N + ix] = blocked ? 1 : 0;
      }
    }
  }

  _validateSpawns() {
    this.spawnValid = this.spawnPoints.map((s) => {
      const ok = this.isFreeForBot(s.x, s.z, 0.65) && this.supportHeight(s.x, s.z, 0) < 0.05;
      if (!ok) console.warn('[World] spawn blocked:', s);
      return ok;
    });
  }

  isFreeForBot(x, z, r = 0.5) {
    if (Math.abs(x) > this.half - 1.8 || Math.abs(z) > this.half - 1.8) return false;
    for (const c of this.colliders) {
      if (!c.blocksMovement) continue;
      if (c.maxY < 0.45 || c.minY > 1.6) continue;
      if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return false;
    }
    for (const rp of this.ramps) {
      if (x > rp.x0 - r && x < rp.x1 + r && z > rp.z0 - r && z < rp.z1 + r) return false;
    }
    return true;
  }

  // ================= 碰撞与查询 =================
  _rampHeightAt(r, x, z) {
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return null;
    const t = (z - r.z0) / (r.z1 - r.z0);
    return lerp(r.h0, r.h1, t);
  }

  _blockedByRamp(oldX, oldZ, newX, newZ, feetY) {
    for (const r of this.ramps) {
      if (newX >= r.x0 && newX <= r.x1 && newZ >= r.z0 && newZ <= r.z1) {
        const h = this._rampHeightAt(r, newX, newZ);
        if (h !== null && h > feetY + 0.64) return true;
      }
    }
    return false;
  }

  // 返回脚下的支撑高度
  supportHeight(x, z, feetY) {
    let best = 0;
    for (const r of this.ramps) {
      const h = this._rampHeightAt(r, x, z);
      if (h !== null && h <= feetY + 0.64) {
        if (h > best) best = h;
      }
    }
    for (const c of this.colliders) {
      if (!c.walkable || !c.blocksMovement) continue;
      const top = c.maxY;
      if (top <= feetY + 0.58 && top > best) {
        if (x > c.minX - 0.16 && x < c.maxX + 0.16 && z > c.minZ - 0.16 && z < c.maxZ + 0.16) {
          best = top;
        }
      }
    }
    return best;
  }

  // 水平移动 + 碰撞，返回 {x, z}
  moveWithCollision(x, z, dx, dz, radius, feetY, height, stepAllow = 0.56) {
    let nx = x + dx;
    let nz = z + dz;
    if (this._blockedByRamp(x, z, nx, z, feetY)) nx = x;
    for (const c of this.colliders) {
      if (!c.blocksMovement) continue;
      if (c.maxY <= feetY + stepAllow + 0.01) continue;
      if (c.minY >= feetY + height) continue;
      if (nx > c.minX - radius && nx < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius) {
        if (dx > 0) nx = Math.min(nx, c.minX - radius);
        else if (dx < 0) nx = Math.max(nx, c.maxX + radius);
      }
    }
    if (this._blockedByRamp(nx, z, nx, nz, feetY)) nz = z;
    for (const c of this.colliders) {
      if (!c.blocksMovement) continue;
      if (c.maxY <= feetY + stepAllow + 0.01) continue;
      if (c.minY >= feetY + height) continue;
      if (nx > c.minX - radius && nx < c.maxX + radius && nz > c.minZ - radius && nz < c.maxZ + radius) {
        if (dz > 0) nz = Math.min(nz, c.minZ - radius);
        else if (dz < 0) nz = Math.max(nz, c.maxZ + radius);
      }
    }
    return { x: nx, z: nz };
  }

  // Bot 圆形碰撞（始终贴地）
  resolveBotCircle(x, z, radius = 0.42) {
    const lim = this.half - 2;
    let nx = clamp(x, -lim, lim);
    let nz = clamp(z, -lim, lim);
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.colliders) {
        if (!c.blocksMovement) continue;
        if (c.maxY < 0.45 || c.minY > 1.7) continue;
        if (nx > c.minX - radius && nx < c.maxX + radius && nz > c.minZ - radius && nz < c.maxZ + radius) {
          const pushL = nx - (c.minX - radius);
          const pushR = (c.maxX + radius) - nx;
          const pushU = nz - (c.minZ - radius);
          const pushD = (c.maxZ + radius) - nz;
          const m = Math.min(pushL, pushR, pushU, pushD);
          if (m === pushL) nx = c.minX - radius;
          else if (m === pushR) nx = c.maxX + radius;
          else if (m === pushU) nz = c.minZ - radius;
          else nz = c.maxZ + radius;
        }
      }
      for (const r of this.ramps) {
        if (nx > r.x0 - radius && nx < r.x1 + radius && nz > r.z0 - radius && nz < r.z1 + radius) {
          const pushL = nx - (r.x0 - radius);
          const pushR = (r.x1 + radius) - nx;
          const pushU = nz - (r.z0 - radius);
          const pushD = (r.z1 + radius) - nz;
          const m = Math.min(pushL, pushR, pushU, pushD);
          if (m === pushL) nx = r.x0 - radius;
          else if (m === pushR) nx = r.x1 + radius;
          else if (m === pushU) nz = r.z0 - radius;
          else nz = r.z1 + radius;
        }
      }
    }
    return { x: clamp(nx, -lim, lim), z: clamp(nz, -lim, lim) };
  }

  // 攀爬目标查询：沿视线方向寻找高度差在 0.5~3.15m 内、可落脚且有头顶空间的平台/障碍物顶面
  findClimbTarget(x, z, feetY, fx, fz, radius = 0.42) {
    const CLIMB_MAX = 3.15;
    const fl = Math.hypot(fx, fz);
    if (fl < 1e-4) return null;
    fx /= fl;
    fz /= fl;
    for (const d of [0.45, 0.65, 0.85, 1.05]) {
      const px = x + fx * d;
      const pz = z + fz * d;
      let top = -1;
      let onCollider = null;
      for (const c of this.colliders) {
        if (!c.blocksMovement) continue;
        const w = c.maxX - c.minX;
        const dd = c.maxZ - c.minZ;
        const mx = Math.min(0.2, w * 0.25);
        const mz = Math.min(0.2, dd * 0.25);
        if (px < c.minX + mx || px > c.maxX - mx || pz < c.minZ + mz || pz > c.maxZ - mz) continue;
        if (c.maxY > feetY + CLIMB_MAX || c.maxY <= feetY + 0.5) continue;
        if (c.maxY > top) {
          top = c.maxY;
          onCollider = c;
        }
      }
      if (top < 0 || !onCollider) continue;
      // 落脚点上方需要足够头顶空间
      let blocked = false;
      for (const c of this.colliders) {
        if (!c.blocksMovement || c === onCollider) continue;
        if (px > c.minX - radius * 0.55 && px < c.maxX + radius * 0.55 && pz > c.minZ - radius * 0.55 && pz < c.maxZ + radius * 0.55) {
          if (c.minY < top + 1.72 && c.maxY > top + 0.18) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;
      // 中途不能被更高的障碍物挡住
      const mx = x + fx * d * 0.55;
      const mz = z + fz * d * 0.55;
      let midBlocked = false;
      for (const c of this.colliders) {
        if (!c.blocksMovement || c === onCollider) continue;
        if (mx > c.minX - 0.1 && mx < c.maxX + 0.1 && mz > c.minZ - 0.1 && mz < c.maxZ + 0.1) {
          if (c.maxY > top + 0.15 && c.minY < feetY + 1.6) {
            midBlocked = true;
            break;
          }
        }
      }
      if (midBlocked) continue;
      return { x: px, z: pz, y: top, collider: onCollider };
    }
    return null;
  }

  // 世界射线检测（静态碰撞 + 地面）
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 180, ignoreGround = false) {
    let bestT = maxDist;
    let hit = null;
    for (const c of this.colliders) {
      if (!c.blocksBullets) continue;
      const r = rayAABB(ox, oy, oz, dx, dy, dz, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ, bestT);
      if (r && r.t < bestT) {
        bestT = r.t;
        hit = { t: r.t, nx: r.nx, ny: r.ny, nz: r.nz, collider: c };
      }
    }
    if (!ignoreGround && dy < -1e-6) {
      const t = -oy / dy;
      if (t > 0 && t < bestT) {
        bestT = t;
        hit = { t, nx: 0, ny: 1, nz: 0, collider: null, ground: true };
      }
    }
    return hit;
  }

  lineBlocked(ax, ay, az, bx, by, bz) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return false;
    const hit = this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 0.15, false);
    return !!hit;
  }

  // ================= 导航 A* =================
  _cellIndex(x, z) {
    const H = this.half;
    const ix = clamp(Math.floor((x + H) / this.navCell), 0, this.navSize - 1);
    const iz = clamp(Math.floor((z + H) / this.navCell), 0, this.navSize - 1);
    return iz * this.navSize + ix;
  }

  _cellCenter(idx) {
    const H = this.half;
    const ix = idx % this.navSize;
    const iz = Math.floor(idx / this.navSize);
    return { x: -H + (ix + 0.5) * this.navCell, z: -H + (iz + 0.5) * this.navCell };
  }

  _nearestFreeCell(x, z) {
    const N = this.navSize;
    const H = this.half;
    let ix = clamp(Math.floor((x + H) / this.navCell), 0, N - 1);
    let iz = clamp(Math.floor((z + H) / this.navCell), 0, N - 1);
    if (!this.navBlocked[iz * N + ix]) return iz * N + ix;
    for (let rad = 1; rad <= 4; rad++) {
      let best = -1;
      let bestD = 1e9;
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue;
          const nx = ix + dx;
          const nz = iz + dz;
          if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
          if (this.navBlocked[nz * N + nx]) continue;
          const c = this._cellCenter(nz * N + nx);
          const d = Math.hypot(c.x - x, c.z - z);
          if (d < bestD) {
            bestD = d;
            best = nz * N + nx;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  findPath(startX, startZ, goalX, goalZ) {
    const N = this.navSize;
    const start = this._nearestFreeCell(startX, startZ);
    const goal = this._nearestFreeCell(goalX, goalZ);
    if (start < 0 || goal < 0) return [];
    if (start === goal) return [{ x: goalX, z: goalZ }];
    const gScore = new Float32Array(N * N).fill(Infinity);
    const fScore = new Float32Array(N * N).fill(Infinity);
    const came = new Int32Array(N * N).fill(-1);
    const closed = new Uint8Array(N * N);
    const open = [start];
    gScore[start] = 0;
    const gc = this._cellCenter(goal);
    const heuristic = (idx) => {
      const c = this._cellCenter(idx);
      const dx = Math.abs(c.x - gc.x);
      const dz = Math.abs(c.z - gc.z);
      return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
    };
    fScore[start] = heuristic(start);
    let guard = 0;
    while (open.length && guard++ < 3000) {
      // 取最小 f
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === goal) {
        const path = [];
        let c = cur;
        while (c !== -1) {
          const cc = this._cellCenter(c);
          path.push({ x: cc.x, z: cc.z });
          c = came[c];
        }
        path.reverse();
        // 起点附近：把最后一个点替换成真实终点
        path[path.length - 1] = { x: goalX, z: goalZ };
        // 路径平滑
        return this._smoothPath(startX, startZ, path);
      }
      closed[cur] = 1;
      const cix = cur % N;
      const ciz = Math.floor(cur / N);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cix + dx;
          const nz = ciz + dz;
          if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
          const ni = nz * N + nx;
          if (this.navBlocked[ni] || closed[ni]) continue;
          if (dx && dz) {
            if (this.navBlocked[ciz * N + nx] || this.navBlocked[nz * N + cix]) continue;
          }
          const step = dx && dz ? 1.4142 : 1;
          const tentative = gScore[cur] + step;
          if (tentative < gScore[ni]) {
            came[ni] = cur;
            gScore[ni] = tentative;
            fScore[ni] = tentative + heuristic(ni);
            if (!open.includes(ni)) open.push(ni);
          }
        }
      }
    }
    return [];
  }

  _smoothPath(startX, startZ, path) {
    if (path.length <= 1) return path;
    const out = [];
    let anchorX = startX;
    let anchorZ = startZ;
    let i = 0;
    while (i < path.length) {
      let far = i;
      for (let j = path.length - 1; j > i; j--) {
        if (this._walkableLine(anchorX, anchorZ, path[j].x, path[j].z)) {
          far = j;
          break;
        }
      }
      out.push(path[far]);
      anchorX = path[far].x;
      anchorZ = path[far].z;
      i = far + 1;
    }
    return out;
  }

  _walkableLine(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / 0.6));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = ax + dx * t;
      const z = az + dz * t;
      if (!this.isFreeForBot(x, z, 0.5)) return false;
    }
    return true;
  }

  // ================= 帧更新 =================
  update(dt, time, camera) {
    if (this.sky && camera) this.sky.position.copy(camera.position);
    for (const a of this.animated) {
      if (a.type === 'radar') {
        a.obj.rotation.y += dt * 0.75;
        const pulse = 0.5 + 0.5 * Math.sin(time * 4.0);
        a.beacon.material.emissiveIntensity = 1.2 + pulse * 3.2;
        a.glow.material.opacity = 0.35 + pulse * 0.65;
      }
    }
    if (this.dust) {
      this.dust.rotation.y = time * 0.005;
      this.dust.position.y = Math.sin(time * 0.18) * 0.15;
    }
  }

  setQuality(preset, renderer) {
    if (this.sun) {
      const want = preset.shadows;
      if (this.sun.castShadow !== want) this.sun.castShadow = want;
      if (want) {
        const size = preset.shadowSize;
        if (this.sun.shadow.mapSize.x !== size) {
          this.sun.shadow.mapSize.set(size, size);
          if (this.sun.shadow.map) {
            this.sun.shadow.map.dispose();
            this.sun.shadow.map = null;
          }
        }
      }
    }
  }
}
