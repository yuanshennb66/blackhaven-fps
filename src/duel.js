// 一打一专属地图：48m × 48m 紧凑对称竞技场（复用沙二 sculta 模块，中心对称保证公平）
import * as THREE from 'three';
import { Dust2World } from './dust2.js';
import { makeConcreteTexture } from './textures.js';
import { DUEL_ARENA_HALF } from './config.js';

export class DuelWorld extends Dust2World {
  constructor(scene, renderer, modules) {
    super(scene, renderer, modules, { mapId: 'duel' });
  }

  _buildDuelArena() {
    this._d2Buckets = new Map();
    this._buildDustSky();
    // 小场地收紧阴影范围，阴影更清晰
    const sc = this.sun.shadow.camera;
    sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36;
    sc.near = 5; sc.far = 190;
    sc.updateProjectionMatrix();
    this.env = { fog: 0xdcc59b, fogNear: 42, fogFar: 150, bg: 0xdcc59b };

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const sandTex = makeConcreteTexture({ base: [201, 172, 121], seed: 77, seams: false, aniso });
    sandTex.repeat.set(12, 12);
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

    this._layoutDuelArena();
    this._flushDustBuckets();

    this.regions = [
      { text: '中庭', x: 0, z: 0, color: 'rgba(255,255,255,0.34)', size: 15 },
      { text: '南通道', x: 0, z: 20.4, color: 'rgba(255,190,90,0.6)', size: 11 },
      { text: '北通道', x: 0, z: -20.4, color: 'rgba(90,200,255,0.6)', size: 11 },
      { text: '东翼', x: 19.6, z: 0, color: 'rgba(255,255,255,0.36)', size: 10 },
      { text: '西翼', x: -19.6, z: 0, color: 'rgba(255,255,255,0.36)', size: 10 },
    ];
    this.tagColors = {
      boundary: '#7a5a36', d2building: '#b08a54', d2wall: '#c9a36a', d2crate: '#8f6a3a',
      d2platform: '#dcb97c', d2barrel: '#4f6a7d', d2annex: '#c9a36a',
    };
    this._defineDuelSpawns();
  }

  _placeBuilding(x0, x1, z0, z1) {
    const w = x1 - x0;
    const d = z1 - z0;
    this._place('d2_building', (x0 + x1) / 2, (z0 + z1) / 2, { sx: w / 10.24, sz: d / 9.95 });
    this._addCollider(x0, x1, z0, z1, 0, 7.2, { walkable: true, tag: 'd2building' });
  }

  _layoutDuelArena() {
    const H = DUEL_ARENA_HALF;
    const lim = H - 2; // 可行走边界 ±22

    // 四周围墙：碰撞 + 沙二墙模块视觉
    this._addCollider(-H, H, -H, -lim, 0, 6, { tag: 'boundary' });
    this._addCollider(-H, H, lim, H, 0, 6, { tag: 'boundary' });
    this._addCollider(-H, -lim, -H, H, 0, 6, { tag: 'boundary' });
    this._addCollider(lim, H, -H, H, 0, 6, { tag: 'boundary' });
    for (let i = 0; i < 6; i++) {
      const p = -20 + i * 8;
      this._place('d2_wall', p, -23.4, { sy: 1.7, sz: 1.4 });
      this._place('d2_wall', p, 23.4, { sy: 1.7, sz: 1.4 });
      this._place('d2_wall', -23.4, p, { sy: 1.7, sz: 1.4, rotY: Math.PI / 2 });
      this._place('d2_wall', 23.4, p, { sy: 1.7, sz: 1.4, rotY: Math.PI / 2 });
    }

    // 四角街区（7m × 6m）：围出中央广场、南北通道与东西两翼
    const buildings = [
      [10, 17, 8.5, 14.5], [-17, -10, -14.5, -8.5],
      [10, 17, -14.5, -8.5], [-17, -10, 8.5, 14.5],
    ];
    for (const [x0, x1, z0, z1] of buildings) this._placeBuilding(x0, x1, z0, z1);

    // 中央高台 + 南北双侧台阶（可走可攀爬）
    this._placePlatform(0, 0);
    this._placeStairs(0, -6.6, -3.0, 3.2, 1.02, false);
    this._placeStairs(0, 3.0, 6.6, 3.2, 1.02, true);
    // 高台中央木箱堆：遮挡南北对穿视线，也是高台掩体
    this._placeCrate(0, 0, 1.6, 1.02);

    // 中央广场掩体（中心对称）
    this._placeCrate(-6.6, 3.6, 1.4, 0);
    this._placeCrate(-6.6, 3.6, 1.1, 1.4);
    this._placeCrate(6.6, -3.6, 1.4, 0);
    this._placeCrate(6.6, -3.6, 1.1, 1.4);
    for (const [x, z] of [[-8.8, -6.8], [8.8, 6.8], [8.8, -6.8], [-8.8, 6.8]]) this._placeBarrel(x, z);

    // 南北通道：可攀爬平顶小屋 + 矮墙掩体（中心对称）
    this._placeAnnex(-7.2, 18.3);
    this._placeAnnex(7.2, -18.3);
    this._tileBlock(-10, -4, 14.9, 15.9, 'wall');
    this._tileBlock(4, 10, -15.9, -14.9, 'wall');

    // 东西两翼：靠建筑一侧摆放木箱与油桶，留出外侧绕行通道
    this._placeCrate(18.4, 4.2, 1.4, 0);
    this._placeCrate(-18.4, -4.2, 1.4, 0);
    this._placeBarrel(18.4, -4.8);
    this._placeBarrel(-18.4, 4.8);
    this._placeCrate(18.4, 11.5, 1.4, 0);
    this._placeCrate(-18.4, -11.5, 1.4, 0);

    // 补充掩体（全部保持 180° 中心对称）
    // 中央广场东西两侧木箱堆
    this._placeCrate(8.6, 0.2, 1.4, 0);
    this._placeCrate(8.6, 0.2, 1.1, 1.4);
    this._placeCrate(-8.6, -0.2, 1.4, 0);
    this._placeCrate(-8.6, -0.2, 1.1, 1.4);
    // 南北通道木箱堆与油桶
    this._placeCrate(6.4, 18.2, 1.4, 0);
    this._placeCrate(6.4, 18.2, 1.1, 1.4);
    this._placeCrate(-6.4, -18.2, 1.4, 0);
    this._placeCrate(-6.4, -18.2, 1.1, 1.4);
    this._placeBarrel(10.8, 19.4);
    this._placeBarrel(-10.8, -19.4);
    // 两翼通道靠外侧油桶
    this._placeBarrel(20.4, 14.2);
    this._placeBarrel(-20.4, -14.2);
  }

  // 南北对称出生点：alpha = 南侧（玩家），bravo = 北侧（对手），同索引互为 180° 中心对称
  _defineDuelSpawns() {
    const raw = [
      [0, 18.6, 'alpha'], [-2.6, 19.8, 'alpha'], [2.6, 19.8, 'alpha'],
      [0, -18.6, 'bravo'], [2.6, -19.8, 'bravo'], [-2.6, -19.8, 'bravo'],
    ];
    this.spawnPoints = raw.map(([x, z, side], i) => ({ id: i, x, z, side, lookX: 0, lookZ: 0 }));
  }
}
