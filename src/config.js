// 游戏核心数值与配置

export const ARENA_HALF = 80;
// 一打一专属竞技场半边长（48m × 48m 紧凑地图）
export const DUEL_ARENA_HALF = 24;

// 武器类别（用于展示分组）
export const WEAPON_CATEGORIES = [
  { id: 'rifle', label: '步枪', en: 'RIFLE' },
  { id: 'smg', label: '冲锋枪', en: 'SMG' },
  { id: 'pistol', label: '手枪', en: 'PISTOL' },
  { id: 'sniper', label: '狙击枪', en: 'SNIPER' },
  { id: 'knife', label: '近战', en: 'MELEE' },
];

export const CATEGORY_ORDER = WEAPON_CATEGORIES.map((c) => c.id);
export const CATEGORY_BY_ID = Object.fromEntries(WEAPON_CATEGORIES.map((c) => [c.id, c]));

// 角色携带槽位：一名角色只携带 1 把主武器 + 1 把副武器 + 1 把近战武器
export const LOADOUT_SLOTS = [
  { id: 'primary', slot: 1, label: '主武器', en: 'PRIMARY', hint: '步枪 / 冲锋枪 / 狙击枪' },
  { id: 'secondary', slot: 2, label: '副武器', en: 'SIDEARM', hint: '手枪' },
  { id: 'melee', slot: 3, label: '近战武器', en: 'MELEE', hint: '匕首 / 刀具' },
];
export const LOADOUT_SLOT_ORDER = LOADOUT_SLOTS.map((s) => s.id);

export const DEFAULT_LOADOUT = { primary: 'rifle', secondary: 'pistol', melee: 'knife' };

// 武器库：13 把枪械 + 6 把近战武器，共 19 件
export const WEAPONS = [
  // ================= 主武器 · 步枪 =================
  {
    id: 'rifle', category: 'rifle', slot: 'primary', switchTime: 0.46,
    name: 'AR-7 风暴', short: 'AR-7', en: 'AR-7 TEMPEST', type: '突击步枪', caliber: '5.56mm', model: 'rifle', sfx: 'rifle',
    fireMode: 'auto', fireLabel: '全自动', rpm: 600, damage: 27, headMult: 2.5, mag: 30, reserve: 180, reloadTime: 2.05,
    falloffStart: 22, falloffEnd: 65, minFalloff: 0.72, hipSpread: 1.35, adsSpread: 0.28, moveSpread: 0.9, airSpread: 2.2,
    bloomPerShot: 0.28, bloomMax: 2.4, bloomRecover: 4.2, adsFov: 52, moveSpeed: 5.0, sprintSpeed: 7.1, adsMoveMult: 0.62,
    recoilPitch: 0.011, recoilYaw: 0.0055, kickBack: 0.038, kickRot: 0.055, kickRoll: 0.028, shake: 0.02, range: 160,
    sightX: 0.043, sightZ: 0.225, adsDist: 0.4, modelLength: 0.94,
    hipPos: [0.092, -0.158, -0.42], hipRot: [0.02, 0.07, -0.02],
    desc: '均衡可靠的全自动步枪，中远距离点射与压枪都很稳定。开放式微型红点瞄具视野通透。',
    stats: { damage: 72, rate: 62, accuracy: 78, mobility: 64, range: 82 }, botWeapon: true,
  },
  {
    id: 'm4a1', category: 'rifle', slot: 'primary', switchTime: 0.46,
    name: 'M4A1 消音', short: 'M4A1', en: 'M4A1 SUPPRESSED', type: '消音步枪', caliber: '5.56mm 消音', model: 'm4a1', sfx: 'm4a1',
    fireMode: 'auto', fireLabel: '全自动', rpm: 666, damage: 26, headMult: 2.6, mag: 30, reserve: 120, reloadTime: 1.95,
    falloffStart: 24, falloffEnd: 70, minFalloff: 0.74, hipSpread: 1.3, adsSpread: 0.24, moveSpread: 0.85, airSpread: 2.1,
    bloomPerShot: 0.24, bloomMax: 2.2, bloomRecover: 4.6, adsFov: 50, moveSpeed: 5.05, sprintSpeed: 7.15, adsMoveMult: 0.64,
    recoilPitch: 0.0095, recoilYaw: 0.0045, kickBack: 0.034, kickRot: 0.05, kickRoll: 0.024, shake: 0.018, range: 165,
    sightX: 0.045, sightZ: 0.223, adsDist: 0.4, modelLength: 0.98,
    hipPos: [0.092, -0.158, -0.43], hipRot: [0.02, 0.07, -0.02],
    desc: '加装消音器的战术卡宾枪，射速略快、后坐柔和，适合中距离连续点射与绕侧偷袭。',
    stats: { damage: 68, rate: 68, accuracy: 84, mobility: 66, range: 84 }, botWeapon: true,
  },
  {
    id: 'm4a4', category: 'rifle', slot: 'primary', switchTime: 0.46,
    name: 'M4A4 卡宾', short: 'M4A4', en: 'M4A4 CARBINE', type: '突击步枪', caliber: '5.56mm', model: 'm4a4', sfx: 'm4a4',
    fireMode: 'auto', fireLabel: '全自动', rpm: 666, damage: 28, headMult: 2.6, mag: 30, reserve: 90, reloadTime: 2.1,
    falloffStart: 22, falloffEnd: 68, minFalloff: 0.72, hipSpread: 1.35, adsSpread: 0.27, moveSpread: 0.9, airSpread: 2.2,
    bloomPerShot: 0.26, bloomMax: 2.4, bloomRecover: 4.3, adsFov: 52, moveSpeed: 5.0, sprintSpeed: 7.1, adsMoveMult: 0.62,
    recoilPitch: 0.0105, recoilYaw: 0.005, kickBack: 0.036, kickRot: 0.052, kickRoll: 0.026, shake: 0.02, range: 160,
    sightX: 0.045, sightZ: 0.223, adsDist: 0.4, modelLength: 0.9,
    hipPos: [0.092, -0.158, -0.42], hipRot: [0.02, 0.07, -0.02],
    desc: '无消音的短管卡宾枪，枪声清脆、节奏紧凑。沙色护木与枪托在沙漠小镇中辨识度极高。',
    stats: { damage: 74, rate: 68, accuracy: 80, mobility: 64, range: 82 }, botWeapon: true,
  },
  {
    id: 'ak47', category: 'rifle', slot: 'primary', switchTime: 0.5,
    name: 'AK-47', short: 'AK-47', en: 'AK-47', type: '突击步枪', caliber: '7.62mm', model: 'ak47', sfx: 'ak47',
    fireMode: 'auto', fireLabel: '全自动', rpm: 600, damage: 36, headMult: 3.0, mag: 30, reserve: 90, reloadTime: 2.45,
    falloffStart: 20, falloffEnd: 64, minFalloff: 0.7, hipSpread: 1.6, adsSpread: 0.38, moveSpread: 1.05, airSpread: 2.5,
    bloomPerShot: 0.4, bloomMax: 3.2, bloomRecover: 3.8, adsFov: 54, moveSpeed: 4.9, sprintSpeed: 6.95, adsMoveMult: 0.58,
    recoilPitch: 0.017, recoilYaw: 0.0085, kickBack: 0.05, kickRot: 0.075, kickRoll: 0.04, shake: 0.03, range: 155,
    sightX: 0.222, sightZ: 0.216, adsDist: 0.9, modelLength: 0.94,
    hipPos: [0.092, -0.158, -0.42], hipRot: [0.02, 0.07, -0.02],
    desc: '经典木托突击步枪，单发伤害极高，爆头一枪致命；代价是后坐力明显，需要短点射控制。',
    stats: { damage: 88, rate: 60, accuracy: 68, mobility: 60, range: 80 }, botWeapon: true,
  },

  // ================= 主武器 · 冲锋枪 =================
  {
    id: 'smg', category: 'smg', slot: 'primary', switchTime: 0.4,
    name: 'Viper-9 蝰蛇', short: 'Viper-9', en: 'VIPER-9', type: '冲锋枪', caliber: '9mm 消音', model: 'smg', sfx: 'smg',
    fireMode: 'auto', fireLabel: '全自动', rpm: 900, damage: 18, headMult: 2.4, mag: 32, reserve: 224, reloadTime: 1.62,
    falloffStart: 12, falloffEnd: 38, minFalloff: 0.55, hipSpread: 1.75, adsSpread: 0.62, moveSpread: 0.6, airSpread: 2.0,
    bloomPerShot: 0.22, bloomMax: 2.8, bloomRecover: 5.2, adsFov: 58, moveSpeed: 5.7, sprintSpeed: 7.9, adsMoveMult: 0.72,
    recoilPitch: 0.0075, recoilYaw: 0.0065, kickBack: 0.026, kickRot: 0.038, kickRoll: 0.032, shake: 0.014, range: 110,
    sightX: 0.059, sightZ: 0.231, adsDist: 0.34, modelLength: 0.66,
    hipPos: [0.09, -0.145, -0.46], hipRot: [0.02, 0.065, -0.025],
    desc: '高射速近战压制利器，腰射灵活，适合贴身缠斗与绕后突袭。',
    stats: { damage: 52, rate: 94, accuracy: 58, mobility: 86, range: 48 }, botWeapon: true,
  },
  {
    id: 'mac10', category: 'smg', slot: 'primary', switchTime: 0.38,
    name: 'MAC-10', short: 'MAC-10', en: 'MAC-10', type: '冲锋枪', caliber: '9mm 消音', model: 'mac10', sfx: 'mac10',
    fireMode: 'auto', fireLabel: '全自动', rpm: 1000, damage: 21, headMult: 2.4, mag: 30, reserve: 120, reloadTime: 1.7,
    falloffStart: 10, falloffEnd: 32, minFalloff: 0.5, hipSpread: 2.0, adsSpread: 0.72, moveSpread: 0.65, airSpread: 2.0,
    bloomPerShot: 0.28, bloomMax: 3.2, bloomRecover: 5.0, adsFov: 60, moveSpeed: 5.85, sprintSpeed: 8.0, adsMoveMult: 0.74,
    recoilPitch: 0.011, recoilYaw: 0.009, kickBack: 0.03, kickRot: 0.045, kickRoll: 0.04, shake: 0.016, range: 90,
    sightX: -0.1, sightZ: 0.232, adsDist: 0.72, modelLength: 0.56,
    hipPos: [0.095, -0.15, -0.44], hipRot: [0.02, 0.06, -0.025],
    desc: '方匣造型的机器手枪，1000 发/分的狂暴射速，近距离泼水般压制，但远距离衰减严重。',
    stats: { damage: 58, rate: 98, accuracy: 50, mobility: 90, range: 40 }, botWeapon: false,
  },
  {
    id: 'mp9', category: 'smg', slot: 'primary', switchTime: 0.38,
    name: 'MP9 蜂刺', short: 'MP9', en: 'MP9', type: '战术冲锋枪', caliber: '9mm', model: 'mp9', sfx: 'mp9',
    fireMode: 'auto', fireLabel: '全自动', rpm: 900, damage: 20, headMult: 2.5, mag: 30, reserve: 120, reloadTime: 1.55,
    falloffStart: 13, falloffEnd: 40, minFalloff: 0.56, hipSpread: 1.55, adsSpread: 0.42, moveSpread: 0.55, airSpread: 1.8,
    bloomPerShot: 0.2, bloomMax: 2.4, bloomRecover: 5.4, adsFov: 56, moveSpeed: 5.9, sprintSpeed: 8.1, adsMoveMult: 0.76,
    recoilPitch: 0.008, recoilYaw: 0.0055, kickBack: 0.024, kickRot: 0.036, kickRoll: 0.026, shake: 0.014, range: 115,
    sightX: 0.047, sightZ: 0.227, adsDist: 0.42, modelLength: 0.58,
    hipPos: [0.09, -0.148, -0.45], hipRot: [0.02, 0.06, -0.025],
    desc: '聚合物机身的紧凑冲锋枪，射速与精准兼顾，开镜后弹道集中，是游走型选手的首选。',
    stats: { damage: 56, rate: 92, accuracy: 68, mobility: 92, range: 54 }, botWeapon: true,
  },

  // ================= 副武器 · 手枪 =================
  {
    id: 'pistol', category: 'pistol', slot: 'secondary', switchTime: 0.32,
    name: 'P9 执法者', short: 'P9', en: 'P9 ENFORCER', type: '手枪', caliber: '9mm', model: 'pistol', sfx: 'pistol',
    fireMode: 'semi', fireLabel: '半自动', rpm: 340, damage: 42, headMult: 2.6, mag: 12, reserve: 96, reloadTime: 1.38,
    falloffStart: 10, falloffEnd: 32, minFalloff: 0.6, hipSpread: 0.95, adsSpread: 0.16, moveSpread: 0.75, airSpread: 1.8,
    bloomPerShot: 0.55, bloomMax: 2.6, bloomRecover: 5.0, adsFov: 62, moveSpeed: 5.9, sprintSpeed: 8.1, adsMoveMult: 0.8,
    recoilPitch: 0.021, recoilYaw: 0.006, kickBack: 0.045, kickRot: 0.105, kickRoll: 0.04, shake: 0.026, range: 100,
    sightX: -0.094, sightZ: 0.157, adsDist: 0.56, modelLength: 0.29,
    hipPos: [0.125, -0.135, -0.44], hipRot: [0.02, 0.03, -0.02],
    desc: '高单发伤害的半自动手枪，三点式氚光机械瞄具清晰不挡视野，是精准射手的备用武器。',
    stats: { damage: 82, rate: 42, accuracy: 86, mobility: 94, range: 56 }, botWeapon: false,
  },
  {
    id: 'usp', category: 'pistol', slot: 'secondary', switchTime: 0.34,
    name: 'USP 消音', short: 'USP', en: 'USP TACTICAL', type: '消音手枪', caliber: '9mm 消音', model: 'usp', sfx: 'usp',
    fireMode: 'semi', fireLabel: '半自动', rpm: 380, damage: 38, headMult: 2.8, mag: 12, reserve: 96, reloadTime: 1.45,
    falloffStart: 11, falloffEnd: 36, minFalloff: 0.62, hipSpread: 0.95, adsSpread: 0.15, moveSpread: 0.7, airSpread: 1.7,
    bloomPerShot: 0.5, bloomMax: 2.4, bloomRecover: 5.2, adsFov: 62, moveSpeed: 6.0, sprintSpeed: 8.2, adsMoveMult: 0.82,
    recoilPitch: 0.018, recoilYaw: 0.005, kickBack: 0.04, kickRot: 0.09, kickRoll: 0.032, shake: 0.022, range: 105,
    sightX: -0.088, sightZ: 0.157, adsDist: 0.58, modelLength: 0.44,
    hipPos: [0.125, -0.135, -0.45], hipRot: [0.02, 0.03, -0.02],
    desc: '加装消音器的战术手枪，射速稍快、后坐轻柔，爆头倍率高达 ×2.8，静默而致命。',
    stats: { damage: 78, rate: 46, accuracy: 90, mobility: 94, range: 60 }, botWeapon: false,
  },
  {
    id: 'deagle', category: 'pistol', slot: 'secondary', switchTime: 0.4,
    name: '沙漠之鹰', short: '沙鹰', en: 'DESERT EAGLE', type: '重型手枪', caliber: '.50 AE', model: 'deagle', sfx: 'deagle',
    fireMode: 'semi', fireLabel: '半自动', rpm: 230, damage: 68, headMult: 3.0, mag: 7, reserve: 42, reloadTime: 1.85,
    falloffStart: 14, falloffEnd: 44, minFalloff: 0.66, hipSpread: 1.5, adsSpread: 0.22, moveSpread: 1.1, airSpread: 2.6,
    bloomPerShot: 0.9, bloomMax: 3.4, bloomRecover: 4.4, adsFov: 60, moveSpeed: 5.7, sprintSpeed: 7.8, adsMoveMult: 0.78,
    recoilPitch: 0.045, recoilYaw: 0.014, kickBack: 0.085, kickRot: 0.19, kickRoll: 0.07, shake: 0.05, range: 120,
    sightX: -0.104, sightZ: 0.196, adsDist: 0.64, modelLength: 0.4,
    hipPos: [0.125, -0.135, -0.44], hipRot: [0.02, 0.03, -0.02],
    desc: '镀铬重型手炮，.50 口径单发 68 伤害，爆头必杀。后坐力与枪口上跳极大，每一发都要稳住准星。',
    stats: { damage: 98, rate: 30, accuracy: 74, mobility: 84, range: 68 }, botWeapon: false,
  },

  // ================= 主武器 · 狙击枪 =================
  {
    id: 'awp', category: 'sniper', slot: 'primary', switchTime: 0.68,
    name: 'AWP', short: 'AWP', en: 'AWP', type: '狙击步枪', caliber: '.338', model: 'awp', sfx: 'awp',
    fireMode: 'bolt', fireLabel: '栓动', scope: true, zoomLabel: '8×', rpm: 42, damage: 118, headMult: 2.2, mag: 5, reserve: 25, reloadTime: 2.9,
    falloffStart: 70, falloffEnd: 160, minFalloff: 0.92, hipSpread: 5.5, adsSpread: 0.02, moveSpread: 2.8, airSpread: 6,
    bloomPerShot: 1.5, bloomMax: 4, bloomRecover: 3.2, adsFov: 20, moveSpeed: 4.35, sprintSpeed: 6.2, adsMoveMult: 0.34,
    recoilPitch: 0.06, recoilYaw: 0.012, kickBack: 0.11, kickRot: 0.2, kickRoll: 0.05, shake: 0.075, range: 220,
    sightX: 0.055, sightZ: 0.292, adsDist: 0.34, modelLength: 1.24,
    hipPos: [0.1, -0.17, -0.4], hipRot: [0.02, 0.08, -0.02],
    desc: '橄榄绿枪身的重型栓动狙击枪，开镜 8 倍镜一枪定乾坤，但拉栓缓慢、移动笨重，腰射极不稳定。',
    stats: { damage: 100, rate: 18, accuracy: 98, mobility: 38, range: 100 }, botWeapon: false,
  },
  {
    id: 'g3sg1', category: 'sniper', slot: 'primary', switchTime: 0.6,
    name: 'G3SG1', short: 'G3SG1', en: 'G3SG1', type: '半自动狙击步枪', caliber: '7.62mm', model: 'g3sg1', sfx: 'g3sg1',
    fireMode: 'semi', fireLabel: '半自动', scope: true, zoomLabel: '4×', rpm: 180, damage: 70, headMult: 2.2, mag: 20, reserve: 60, reloadTime: 2.6,
    falloffStart: 55, falloffEnd: 140, minFalloff: 0.88, hipSpread: 4.2, adsSpread: 0.03, moveSpread: 2.2, airSpread: 5,
    bloomPerShot: 1.1, bloomMax: 3.4, bloomRecover: 3.6, adsFov: 26, moveSpeed: 4.75, sprintSpeed: 6.7, adsMoveMult: 0.42,
    recoilPitch: 0.036, recoilYaw: 0.012, kickBack: 0.07, kickRot: 0.13, kickRoll: 0.045, shake: 0.05, range: 200,
    sightX: 0.05, sightZ: 0.286, adsDist: 0.34, modelLength: 1.14,
    hipPos: [0.1, -0.17, -0.41], hipRot: [0.02, 0.08, -0.02],
    desc: '20 发弹匣的半自动狙击步枪，4 倍镜可连续跟枪补射，适合封锁中远距离通道。',
    stats: { damage: 80, rate: 42, accuracy: 88, mobility: 48, range: 92 }, botWeapon: false,
  },
  {
    id: 'ssg08', category: 'sniper', slot: 'primary', switchTime: 0.58,
    name: 'SSG 08', short: 'SSG 08', en: 'SSG 08', type: '轻型狙击步枪', caliber: '.308', model: 'ssg08', sfx: 'ssg08',
    fireMode: 'bolt', fireLabel: '栓动', scope: true, zoomLabel: '6×', rpm: 52, damage: 92, headMult: 2.2, mag: 10, reserve: 40, reloadTime: 2.55,
    falloffStart: 65, falloffEnd: 150, minFalloff: 0.9, hipSpread: 5.0, adsSpread: 0.02, moveSpread: 2.5, airSpread: 5.5,
    bloomPerShot: 1.3, bloomMax: 3.6, bloomRecover: 3.4, adsFov: 22, moveSpeed: 4.7, sprintSpeed: 6.6, adsMoveMult: 0.4,
    recoilPitch: 0.048, recoilYaw: 0.01, kickBack: 0.09, kickRot: 0.16, kickRoll: 0.045, shake: 0.06, range: 210,
    sightX: 0.05, sightZ: 0.276, adsDist: 0.34, modelLength: 1.1,
    hipPos: [0.1, -0.17, -0.41], hipRot: [0.02, 0.08, -0.02],
    desc: '轻量化的栓动狙击枪，10 发弹匣与 6 倍镜兼顾机动与精度，拉栓节奏比 AWP 更轻快。',
    stats: { damage: 90, rate: 26, accuracy: 94, mobility: 52, range: 96 }, botWeapon: false,
  },

  // ================= 近战武器（重量决定切换速度、伤害与移速） =================
  {
    id: 'knife', category: 'knife', slot: 'melee', weight: 0.42, switchTime: 0.46,
    name: '暗刃', short: '暗刃', en: 'NIGHTBLADE', type: '战术近战', caliber: '近战', model: 'knife', sfx: 'knife',
    fireMode: 'melee', fireLabel: '近战', rpm: 118, damage: 90, headMult: 2.0, mag: 0, reserve: 0, reloadTime: 0,
    falloffStart: 99, falloffEnd: 100, minFalloff: 1, hipSpread: 0, adsSpread: 0, moveSpread: 0, airSpread: 0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 1, adsFov: 78, moveSpeed: 6.4, sprintSpeed: 8.5, adsMoveMult: 1,
    recoilPitch: 0, recoilYaw: 0, kickBack: 0.05, kickRot: 0.08, kickRoll: 0.18, shake: 0.02, range: 2.6,
    sightX: 0, sightZ: 0, adsDist: 0.3, modelLength: 0.4,
    hipPos: [0.075, -0.16, -0.48], hipRot: [0.32, 0.62, -0.32],
    desc: '轻量战术直刀，挥砍迅捷。爆头或背刺可造成致命伤害，持刀移动更快。',
    stats: { damage: 86, rate: 60, accuracy: 100, mobility: 92, range: 12 }, botWeapon: false,
  },
  {
    id: 'dagger', category: 'knife', slot: 'melee', weight: 0.28, switchTime: 0.32,
    name: '突击匕首', short: '突击匕首', en: 'ASSAULT DAGGER', type: '双刃匕首', caliber: '近战', model: 'dagger', sfx: 'knife',
    fireMode: 'melee', fireLabel: '近战', rpm: 132, damage: 68, headMult: 2.0, mag: 0, reserve: 0, reloadTime: 0,
    falloffStart: 99, falloffEnd: 100, minFalloff: 1, hipSpread: 0, adsSpread: 0, moveSpread: 0, airSpread: 0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 1, adsFov: 78, moveSpeed: 6.55, sprintSpeed: 8.7, adsMoveMult: 1,
    recoilPitch: 0, recoilYaw: 0, kickBack: 0.05, kickRot: 0.08, kickRoll: 0.18, shake: 0.018, range: 2.3,
    sightX: 0, sightZ: 0, adsDist: 0.3, modelLength: 0.44,
    hipPos: [0.078, -0.16, -0.47], hipRot: [0.3, 0.6, -0.3],
    desc: '双刃突击匕首，重量仅 0.28kg，切换与挥刺极快，适合快速补刀与切枪衔接。',
    stats: { damage: 72, rate: 78, accuracy: 100, mobility: 98, range: 10 }, botWeapon: false,
  },
  {
    id: 'butterfly', category: 'knife', slot: 'melee', weight: 0.32, switchTime: 0.34,
    name: '蝴蝶刀', short: '蝴蝶刀', en: 'BUTTERFLY KNIFE', type: '甩刀', caliber: '近战', model: 'butterfly', sfx: 'knife',
    fireMode: 'melee', fireLabel: '近战', rpm: 150, damage: 62, headMult: 2.0, mag: 0, reserve: 0, reloadTime: 0,
    falloffStart: 99, falloffEnd: 100, minFalloff: 1, hipSpread: 0, adsSpread: 0, moveSpread: 0, airSpread: 0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 1, adsFov: 78, moveSpeed: 6.6, sprintSpeed: 8.8, adsMoveMult: 1,
    recoilPitch: 0, recoilYaw: 0, kickBack: 0.05, kickRot: 0.08, kickRoll: 0.2, shake: 0.016, range: 2.2,
    sightX: 0, sightZ: 0, adsDist: 0.3, modelLength: 0.4,
    hipPos: [0.078, -0.16, -0.47], hipRot: [0.3, 0.6, -0.3],
    desc: '双柄甩刀，重量 0.32kg，挥砍速度极快、切换轻巧，但单次伤害偏低，讲究连击。',
    stats: { damage: 66, rate: 90, accuracy: 100, mobility: 97, range: 8 }, botWeapon: false,
  },
  {
    id: 'karambit', category: 'knife', slot: 'melee', weight: 0.26, switchTime: 0.3,
    name: '爪子刀', short: '爪子刀', en: 'KARAMBIT', type: '弯爪刀', caliber: '近战', model: 'karambit', sfx: 'knife',
    fireMode: 'melee', fireLabel: '近战', rpm: 162, damage: 58, headMult: 2.0, mag: 0, reserve: 0, reloadTime: 0,
    falloffStart: 99, falloffEnd: 100, minFalloff: 1, hipSpread: 0, adsSpread: 0, moveSpread: 0, airSpread: 0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 1, adsFov: 78, moveSpeed: 6.65, sprintSpeed: 8.9, adsMoveMult: 1,
    recoilPitch: 0, recoilYaw: 0, kickBack: 0.05, kickRot: 0.08, kickRoll: 0.22, shake: 0.015, range: 2.1,
    sightX: 0, sightZ: 0, adsDist: 0.3, modelLength: 0.38,
    hipPos: [0.078, -0.16, -0.47], hipRot: [0.3, 0.6, -0.3],
    desc: '带指环的弯爪刀，全游戏最轻（0.26kg），切换与出刀最快，适合极限游走与贴脸连斩。',
    stats: { damage: 62, rate: 96, accuracy: 100, mobility: 100, range: 7 }, botWeapon: false,
  },
  {
    id: 'talon', category: 'knife', slot: 'melee', weight: 0.62, switchTime: 0.5,
    name: '爪刀', short: '爪刀', en: 'TALON KNIFE', type: '重型弯爪刀', caliber: '近战', model: 'talon', sfx: 'knife',
    fireMode: 'melee', fireLabel: '近战', rpm: 112, damage: 84, headMult: 2.0, mag: 0, reserve: 0, reloadTime: 0,
    falloffStart: 99, falloffEnd: 100, minFalloff: 1, hipSpread: 0, adsSpread: 0, moveSpread: 0, airSpread: 0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 1, adsFov: 78, moveSpeed: 6.3, sprintSpeed: 8.4, adsMoveMult: 1,
    recoilPitch: 0, recoilYaw: 0, kickBack: 0.055, kickRot: 0.09, kickRoll: 0.2, shake: 0.024, range: 2.5,
    sightX: 0, sightZ: 0, adsDist: 0.3, modelLength: 0.43,
    hipPos: [0.078, -0.162, -0.47], hipRot: [0.32, 0.62, -0.32],
    desc: '带锯齿刀背的重型爪刀，0.62kg 的分量换来 84 点单发伤害与更远的攻击距离，切换略慢。',
    stats: { damage: 84, rate: 64, accuracy: 100, mobility: 86, range: 13 }, botWeapon: false,
  },
  {
    id: 'katana', category: 'knife', slot: 'melee', weight: 1.18, switchTime: 0.72,
    name: '武士刀', short: '武士刀', en: 'KATANA', type: '长刀', caliber: '近战', model: 'katana', sfx: 'knife',
    fireMode: 'melee', fireLabel: '近战', rpm: 82, damage: 112, headMult: 2.0, mag: 0, reserve: 0, reloadTime: 0,
    falloffStart: 99, falloffEnd: 100, minFalloff: 1, hipSpread: 0, adsSpread: 0, moveSpread: 0, airSpread: 0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 1, adsFov: 78, moveSpeed: 6.05, sprintSpeed: 8.15, adsMoveMult: 1,
    recoilPitch: 0, recoilYaw: 0, kickBack: 0.065, kickRot: 0.11, kickRoll: 0.24, shake: 0.03, range: 3.3,
    sightX: 0, sightZ: 0, adsDist: 0.3, modelLength: 1.0,
    hipPos: [0.085, -0.17, -0.5], hipRot: [0.34, 0.7, -0.36],
    desc: '最重的近战武器（1.18kg）：切换与挥刀最慢，但单发 112 伤害、3.3 米超长刀身，一刀即可重创甚至击杀。',
    stats: { damage: 100, rate: 46, accuracy: 100, mobility: 76, range: 20 }, botWeapon: false,
  },
];

export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const WEAPON_ORDER = WEAPONS.map((w) => w.id);
export const WEAPONS_BY_CATEGORY = Object.fromEntries(
  WEAPON_CATEGORIES.map((c) => [c.id, WEAPONS.filter((w) => w.category === c.id)]),
);
export const WEAPONS_BY_SLOT = Object.fromEntries(
  LOADOUT_SLOT_ORDER.map((s) => [s, WEAPONS.filter((w) => w.slot === s)]),
);

// ================= 商店 / 投掷物 / 盔甲 / 经济 =================
export const THROWABLES = {
  he: { id: 'he', name: '高爆手雷', short: '高爆', price: 300, max: 1, desc: '2 秒后引爆，半径 6m 内最高 90 点爆炸伤害（会伤及自己）' },
  flash: { id: 'flash', name: '闪光弹', short: '闪光', price: 200, max: 2, desc: '致盲面向爆点的敌人约 2.5 秒，攻防必备' },
  smoke: { id: 'smoke', name: '烟雾弹', short: '烟雾', price: 300, max: 1, desc: '生成持续 12 秒的烟幕，阻挡敌我视线与射击' },
};
export const THROWABLE_ORDER = ['he', 'flash', 'smoke'];
export const ARMOR_ITEMS = {
  vest: { id: 'vest', name: '防弹衣', price: 650, armor: 100, helmet: false, desc: '吸收 45% 躯干伤害，护甲耗尽前持续生效' },
  vesthelm: { id: 'vesthelm', name: '防弹衣 + 头盔', price: 1000, armor: 100, helmet: true, desc: '护甲 100 并减免爆头伤害' },
};
export const WEAPON_PRICES = {
  rifle: 2700, m4a1: 2900, m4a4: 3100, ak47: 2700, smg: 1250, mac10: 1050, mp9: 1250,
  awp: 4750, g3sg1: 5000, ssg08: 1700, pistol: 200, usp: 400, deagle: 700,
  knife: 0, dagger: 400, butterfly: 950, karambit: 800, talon: 1200, katana: 1400,
};
export const ATTACK_ECONOMY = {
  startMoney: 800, killReward: 300, roundWin: 3000, roundLoss: 1400, plantReward: 300, defuseReward: 300, maxMoney: 16000,
};
export const ATTACK_CONFIG = {
  winsNeeded: 4, buyTime: 10, roundTime: 105, bombTime: 35, plantTime: 3.2, defuseTime: 4.0,
  roundEndTime: 4.0, defuseRange: 2.4, siteRadius: 9.5,
};

// 命中部位：伤害倍率（头部使用武器 headMult）与训练场得分
export const ZONES = {
  head: { id: 'head', label: '头部', mult: 1, training: 100, color: '#ffd15c' },
  chest: { id: 'chest', label: '躯干', mult: 1.0, training: 50, color: '#ffffff' },
  abdomen: { id: 'abdomen', label: '腹部', mult: 0.85, training: 30, color: '#d6dde8' },
  arms: { id: 'arms', label: '手臂', mult: 0.7, training: 15, color: '#9fb4cc' },
  legs: { id: 'legs', label: '腿部', mult: 0.6, training: 15, color: '#9fb4cc' },
};

export const ZONE_LABELS = { head: '爆头', chest: '躯干', abdomen: '腹部', arms: '手臂', legs: '腿部' };

// AI 佣兵档案
export const BOT_ROSTER = [
  { name: 'Viper', cn: '蝰蛇', color: '#ff7a4d', weapon: 'AR-7 风暴', damage: 11, interval: 0.135, burst: [3, 5], reaction: 0.42, spread: 2.2, preferRange: 20, aggression: 0.82 },
  { name: 'Onyx', cn: '黑曜', color: '#ff4d6d', weapon: 'AK-47', damage: 12, interval: 0.16, burst: [2, 4], reaction: 0.52, spread: 2.6, preferRange: 24, aggression: 0.64 },
  { name: 'Kestrel', cn: '红隼', color: '#4dd8ff', weapon: 'Viper-9 蝰蛇', damage: 8, interval: 0.1, burst: [4, 6], reaction: 0.48, spread: 3.0, preferRange: 14, aggression: 0.88 },
  { name: 'Rook', cn: '堡垒', color: '#69e6a8', weapon: 'M4A1 消音', damage: 12, interval: 0.15, burst: [3, 4], reaction: 0.56, spread: 2.0, preferRange: 26, aggression: 0.55 },
  { name: 'Wraith', cn: '幽魂', color: '#c084fc', weapon: 'Viper-9 蝰蛇', damage: 9, interval: 0.105, burst: [3, 5], reaction: 0.46, spread: 2.9, preferRange: 16, aggression: 0.76 },
  { name: 'Talon', cn: '利爪', color: '#ffb347', weapon: 'MP9 蜂刺', damage: 9, interval: 0.11, burst: [3, 5], reaction: 0.5, spread: 3.0, preferRange: 16, aggression: 0.74 },
  { name: 'Mako', cn: '灰鲭', color: '#f472b6', weapon: 'M4A4 卡宾', damage: 11, interval: 0.15, burst: [2, 4], reaction: 0.55, spread: 2.5, preferRange: 22, aggression: 0.6 },
  { name: 'Sable', cn: '黑貂', color: '#a3e635', weapon: 'AR-7 风暴', damage: 11, interval: 0.145, burst: [3, 4], reaction: 0.5, spread: 2.4, preferRange: 21, aggression: 0.7 },
];

export const MODES = {
  ffa: {
    id: 'ffa', name: '大乱斗', en: 'FREE-FOR-ALL', badge: '主力玩法', duration: 300, respawn: 2.6,
    desc: '6 名佣兵空降黑港，无限复活，各自为战。5 分钟内击杀次数最多者获胜。',
    rules: ['6 人各自为战', '无限复活 · 2.6 秒重返战场', '5 分钟限时 · 击杀最多者胜', '击杀回复部分备弹 · 商店免费补给'],
    accent: '#ff9d3c',
  },
  team: {
    id: 'team', name: '团队对抗', en: 'TEAM DEATHMATCH', badge: '对抗模式 · 3V3', duration: 300, respawn: 2.8,
    desc: '对抗模式：ALPHA 与 BRAVO 两支小队展开 3V3 团队对抗，与 AI 队友协同推进，5 分钟内团队击杀数领先者获胜。',
    rules: ['3V3 团队对抗', '与 2 名 AI 队友并肩作战', '5 分钟限时 · 团队击杀多者胜', '队友与敌军均会无限复活'],
    accent: '#45d6ff',
  },
  duel: {
    id: 'duel', name: '一打一', en: '1V1 DUEL', badge: '单挑对决 · 1V1', duration: 300, respawn: 2.2,
    killTarget: 8, map: 'duel',
    desc: '1V1 单挑：在 48×48 米紧凑竞技场中，你与一名精英 AI 佣兵正面对决，无限复活。先拿下 8 次击杀立即获胜；若 5 分钟时间耗尽，则击杀数领先者胜。',
    rules: ['1V1 单挑 · 48×48 米紧凑竞技场', '中央高台与木箱掩体 · 可攀爬', '先拿下 8 次击杀立即获胜', '无限复活 · 5 分钟到点击杀领先者胜'],
    accent: '#ff5a9d',
  },
  attack: {
    id: 'attack', name: '攻防模式', en: 'ATTACK / DEFEND', badge: '爆破对抗 · 沙二地图', duration: 0, respawn: 0,
    map: 'dust2',
    desc: '在沙二风格小镇展开 3V3 攻防爆破：你与 2 名 AI 队友担任进攻方，携带炸弹前往 A / B 包点安放并引爆；3 名防守方 AI 会阻止你或拆除炸弹。先赢 4 回合获胜。',
    rules: ['3V3 攻防 · 你与 2 名队友进攻', '在 A / B 包点按住 E 安放炸弹并引爆', '防守方会击杀你或拆弹', '商店购买需要金钱 · 先赢 4 回合获胜'],
    accent: '#f5c451',
  },
  training: {
    id: 'training', name: '训练场', en: 'FIRING RANGE', badge: '枪法特训', duration: 0, respawn: 0,
    desc: '在专属靶场自由练习枪法：固定靶、横移靶与远近靶位。头部 100 分，躯干 50 分，腹部 30 分，四肢 15 分。',
    rules: ['无限备弹 · 自由练习', '固定靶 + 移动靶 + 远距离靶', '连续命中触发连击倍率', '随时重置成绩或查看训练报告'],
    accent: '#9be564',
  },
};

export const MODE_ORDER = ['ffa', 'team', 'duel', 'attack', 'training'];

// ================= 键位配置 =================
// 动作 → KeyboardEvent.code；可在「设置 → 键位调整」中自定义并持久化
export const DEFAULT_KEYBINDS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  sprint: 'ShiftLeft', jump: 'Space', crouch: 'KeyC',
  reload: 'KeyR', inspect: 'KeyI', quickSwap: 'KeyQ', quickKnife: 'KeyV',
  nade: 'Digit4', throwNade: 'KeyG', plantBomb: 'KeyE',
  slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3',
  shop: 'KeyB', scoreboard: 'Tab', mute: 'KeyM',
};

export const KEY_ACTIONS = [
  { id: 'forward', label: '前进', group: '移动' },
  { id: 'back', label: '后退', group: '移动' },
  { id: 'left', label: '左移', group: '移动' },
  { id: 'right', label: '右移', group: '移动' },
  { id: 'sprint', label: '冲刺（冲刺中按蹲伏=滑铲）', group: '移动' },
  { id: 'jump', label: '跳跃 / 攀爬', group: '移动' },
  { id: 'crouch', label: '蹲伏 / 滑铲', group: '移动' },
  { id: 'reload', label: '换弹', group: '战斗' },
  { id: 'inspect', label: '检视武器', group: '战斗' },
  { id: 'quickSwap', label: '快速切枪', group: '战斗' },
  { id: 'quickKnife', label: '切刀 / 切回', group: '战斗' },
  { id: 'nade', label: '切换投掷物', group: '战斗' },
  { id: 'throwNade', label: '投掷', group: '战斗' },
  { id: 'plantBomb', label: '安放炸弹', group: '战斗' },
  { id: 'slot1', label: '主武器', group: '武器槽位' },
  { id: 'slot2', label: '副武器', group: '武器槽位' },
  { id: 'slot3', label: '近战武器', group: '武器槽位' },
  { id: 'shop', label: '打开商店', group: '界面' },
  { id: 'scoreboard', label: '战绩面板', group: '界面' },
  { id: 'mute', label: '静音开关', group: '界面' },
];

export const KEY_GROUPS = ['移动', '战斗', '武器槽位', '界面'];
export const KEY_ACTION_LABEL = Object.fromEntries(KEY_ACTIONS.map((a) => [a.id, a.label]));

// 默认设置（持久化到 localStorage）
export const DEFAULT_SETTINGS = {
  sensitivity: 1.0,
  touchSensitivity: 1.0,
  volume: 0.65,
  quality: 'high', // high | balanced | low
  touchMode: 'auto', // auto | on | off
  adsSwipe: true, // 触屏开镜时是否允许划屏转动视角
  showFps: true,
  keybinds: { ...DEFAULT_KEYBINDS },
  loadout: { ...DEFAULT_LOADOUT },
  // 触屏按键自定义布局：{ [控件id]: { x, y, s } }，x/y 为视口宽高比例，s 为缩放
  touchLayout: {},
};

export const TRAINING_TARGETS = [
  { id: 't1', x: 0, z: 60.5, distance: 10, kind: 'static', label: '10M' },
  { id: 't2', x: -6.2, z: 56, distance: 15, kind: 'moving', range: 4.2, speed: 1.25, phase: 0.2, label: '15M' },
  { id: 't3', x: 6.4, z: 52, distance: 19, kind: 'static', label: '19M' },
  { id: 't4', x: -5.2, z: 48, distance: 23, kind: 'moving', range: 5.2, speed: 0.95, phase: 1.6, label: '23M' },
  { id: 't5', x: 0.5, z: 44, distance: 27, kind: 'static', label: '27M' },
  { id: 't6', x: 0, z: 38.5, distance: 33, kind: 'moving', range: 6.5, speed: 0.8, phase: 3.0, label: '33M' },
];

export const TRAINING_SPAWN = { x: 0, z: 71.5, yaw: 0 };

// 帧率与画质档位
export const QUALITY_PRESETS = {
  high: { pixelRatio: 1.6, shadows: true, shadowSize: 2048, particles: 1.0 },
  balanced: { pixelRatio: 1.25, shadows: true, shadowSize: 1024, particles: 0.75 },
  low: { pixelRatio: 1.0, shadows: false, shadowSize: 512, particles: 0.5 },
};
