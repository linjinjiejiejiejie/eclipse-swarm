// 星蚀虫潮 · 全部可调数据：玩家 / 武器 / 被动 / 敌人 / 波次 / 机体 / 局外升级 / 配色
// 调平衡只改这个文件即可。

export const CONFIG = {
  runDuration: 900, // 一局 15 分钟
  logicW: 1280,
  logicH: 720,
  maxEnemies: 300,
  spawnRadius: 880, // 屏幕外生成半径
  despawnRadius: 2100,
  eliteTimes: [180, 360, 540, 720], // 精英波
  bossTime: 900,
  player: {
    hp: 120,
    speed: 268,
    r: 15,
    pickupRadius: 110,
    hitIframe: 0.75,
    // 全局武器伤害倍率（整体难度旋钮，只影响实际伤害，不改变面板数字）
    weaponDmgScale: 1.4,
  },
  xp: {
    // 升到下一级所需：base + growth*lv + lv^1.7（高等级更陡，避免 10 分钟就满配）
    need: (lv) => Math.floor(4 + 2.6 * lv + Math.pow(lv, 1.6)),
  },
  spawn: {
    // 每秒生成数量随分钟增长
    rate: (minute) => 1.25 + minute * 0.62,
    burst: (minute) => Math.max(1, Math.round(1 + minute * 0.22)),
    hpMul: (minute) => 1 + minute * 0.42,
    // 敌人伤害成长较缓，避免中后期一次接触就掉半管血
    dmgMul: (minute) => 0.55 + minute * 0.09,
    speedMul: (minute) => 1 + Math.min(0.35, minute * 0.022),
  },
};

// ───────────────────────── 武器 ─────────────────────────
// 每级 stats 覆盖：dmg/cd/count/...；level 5 自动"进化"（evolved 标记用于 UI 与特效）
export const WEAPONS = {
  pulse: {
    id: 'pulse', name: '脉冲弩', evolvedName: '星陨脉冲', icon: 'bullet_pulse', color: '#5ee6ff',
    desc: '自动锁定最近的敌人，射出高速能量弹',
    maxLevel: 5,
    levels: [
      { dmg: 11, cd: 0.62, count: 1, speed: 660, pierce: 0, size: 28 },
      { dmg: 14, cd: 0.55, count: 1, speed: 680, pierce: 0, size: 30 },
      { dmg: 17, cd: 0.50, count: 2, speed: 700, pierce: 0, size: 30 },
      { dmg: 21, cd: 0.44, count: 2, speed: 730, pierce: 1, size: 32 },
      { dmg: 28, cd: 0.36, count: 3, speed: 780, pierce: 1, size: 36, evolved: true },
    ],
  },
  orbit: {
    id: 'orbit', name: '环绕无人机', evolvedName: '蜂群立场', icon: 'p_drone', color: '#8affc1',
    desc: '两架无人机环绕你飞行，撞击并持续伤害敌人',
    maxLevel: 5,
    levels: [
      { count: 2, radius: 84, spin: 2.2, dmg: 8, hitCd: 0.45, size: 22 },
      { count: 2, radius: 94, spin: 2.5, dmg: 11, hitCd: 0.44, size: 24 },
      { count: 3, radius: 98, spin: 2.7, dmg: 12, hitCd: 0.42, size: 24 },
      { count: 3, radius: 110, spin: 3.0, dmg: 15, hitCd: 0.40, size: 26 },
      { count: 4, radius: 116, spin: 3.3, dmg: 21, hitCd: 0.36, size: 28, evolved: true },
    ],
  },
  arc: {
    id: 'arc', name: '电弧链', evolvedName: '雷暴矩阵', icon: 'p_arc', color: '#c39bff',
    desc: '释放闪电链，依次跳跃到附近多个敌人',
    maxLevel: 5,
    levels: [
      { dmg: 9, cd: 1.15, chains: 2, range: 175 },
      { dmg: 12, cd: 1.05, chains: 2, range: 185 },
      { dmg: 15, cd: 0.95, chains: 3, range: 195 },
      { dmg: 19, cd: 0.84, chains: 4, range: 210 },
      { dmg: 26, cd: 0.70, chains: 5, range: 232, evolved: true },
    ],
  },
  spread: {
    id: 'spread', name: '散射炮', evolvedName: '裂空炮阵', icon: 'bullet_spread', color: '#7dffb0',
    desc: '朝最近敌人扇形喷射弹幕',
    maxLevel: 5,
    levels: [
      { dmg: 7, cd: 1.00, count: 4, spreadDeg: 40, speed: 580, pierce: 0, size: 26 },
      { dmg: 8, cd: 0.92, count: 5, spreadDeg: 44, speed: 600, pierce: 0, size: 26 },
      { dmg: 10, cd: 0.84, count: 6, spreadDeg: 48, speed: 620, pierce: 0, size: 28 },
      { dmg: 12, cd: 0.75, count: 7, spreadDeg: 54, speed: 640, pierce: 1, size: 30 },
      { dmg: 15, cd: 0.64, count: 9, spreadDeg: 62, speed: 670, pierce: 1, size: 32, evolved: true },
    ],
  },
  nova: {
    id: 'nova', name: '新星地雷', evolvedName: '奇点雷区', icon: 'p_ring', color: '#ffb85e',
    desc: '在身后布下地雷，靠近的敌人会引爆它',
    maxLevel: 5,
    levels: [
      { dmg: 26, cd: 2.6, radius: 96, fuse: 1.1, count: 1 },
      { dmg: 34, cd: 2.4, radius: 108, fuse: 1.1, count: 1 },
      { dmg: 40, cd: 2.2, radius: 118, fuse: 1.0, count: 2 },
      { dmg: 52, cd: 2.0, radius: 132, fuse: 1.0, count: 2 },
      { dmg: 72, cd: 1.7, radius: 152, fuse: 0.9, count: 3, evolved: true },
    ],
  },
  missile: {
    id: 'missile', name: '追踪导弹', evolvedName: '灭绝齐射', icon: 'bullet_missile', color: '#ff7f9e',
    desc: '发射自动追踪的导弹，命中后小范围爆炸',
    maxLevel: 5,
    levels: [
      { dmg: 22, cd: 2.4, count: 2, splash: 52, speed: 430, turn: 4.6, size: 30 },
      { dmg: 26, cd: 2.2, count: 2, splash: 60, speed: 440, turn: 4.8, size: 30 },
      { dmg: 30, cd: 2.0, count: 3, splash: 66, speed: 460, turn: 5.1, size: 32 },
      { dmg: 37, cd: 1.8, count: 3, splash: 74, speed: 480, turn: 5.4, size: 34 },
      { dmg: 48, cd: 1.5, count: 4, splash: 86, speed: 510, turn: 5.8, size: 38, evolved: true },
    ],
  },
};

export const WEAPON_ORDER = ['pulse', 'orbit', 'arc', 'spread', 'nova', 'missile'];

// ───────────────────────── 被动 ─────────────────────────
export const PASSIVES = {
  dmg: { id: 'dmg', name: '增幅核心', icon: 'p_magic', color: '#ff9f43', maxLevel: 5, desc: (lv) => `伤害 +12%（当前 +${lv * 12}%）` },
  rate: { id: 'rate', name: '超频回路', icon: 'p_trace', color: '#5ee6ff', maxLevel: 5, desc: (lv) => `攻击速度 +10%（当前 +${lv * 10}%）` },
  speed: { id: 'speed', name: '推进器', icon: 'p_spark', color: '#8affc1', maxLevel: 5, desc: (lv) => `移动速度 +7%（当前 +${lv * 7}%）` },
  hp: { id: 'hp', name: '装甲板', icon: 'fx_shield', color: '#ffd166', maxLevel: 5, desc: (lv) => `最大生命 +20（当前 +${lv * 20}）` },
  pickup: { id: 'pickup', name: '磁力线圈', icon: 'p_glow', color: '#7dd3fc', maxLevel: 3, desc: (lv) => `拾取范围 +30%（当前 +${lv * 30}%）` },
  crit: { id: 'crit', name: '瞄准芯片', icon: 'fx_cursor', color: '#ff7f9e', maxLevel: 5, desc: (lv) => `暴击率 +7%（当前 +${lv * 7}%）` },
  regen: { id: 'regen', name: '纳米修复', icon: 'p_star', color: '#a3ffa3', maxLevel: 5, desc: (lv) => `每秒回复 +0.5 生命（当前 +${(lv * 0.5).toFixed(1)}）` },
};
export const PASSIVE_ORDER = ['dmg', 'rate', 'speed', 'hp', 'pickup', 'crit', 'regen'];

// 被动叠加计算结果
export function computeStats(passives, meta = {}) {
  const lv = (id) => passives.get(id) || 0;
  return {
    damageMul: 1 + lv('dmg') * 0.12 + (meta.dmg || 0),
    attackSpeedMul: 1 + lv('rate') * 0.1,
    speedMul: 1 + lv('speed') * 0.07 + (meta.speed || 0),
    hpBonus: lv('hp') * 20 + (meta.hp || 0),
    pickupMul: 1 + lv('pickup') * 0.3,
    critChance: Math.min(0.6, lv('crit') * 0.07 + (meta.crit || 0)),
    critMul: 1.85,
    regen: lv('regen') * 0.5,
  };
}

// ───────────────────────── 敌人 ─────────────────────────
export const ENEMIES = {
  grunt: { id: 'grunt', name: '爬虫', sprite: 'enemy_grunt', hp: 22, speed: 74, r: 17, dmg: 8, xp: 1, size: 40, behavior: 'chase', coin: 0.08 },
  rusher: { id: 'rusher', name: '冲锋虫', sprite: 'enemy_rusher', hp: 18, speed: 148, r: 15, dmg: 9, xp: 1, size: 34, behavior: 'rusher', coin: 0.06 },
  splitter: { id: 'splitter', name: '分裂虫', sprite: 'enemy_splitter', hp: 56, speed: 62, r: 21, dmg: 10, xp: 3, size: 48, behavior: 'splitter', coin: 0.1 },
  shooter: { id: 'shooter', name: '射手虫', sprite: 'enemy_shooter', hp: 44, speed: 54, r: 19, dmg: 9, xp: 4, size: 46, behavior: 'shooter', coin: 0.12 },
  bomber: { id: 'bomber', name: '自爆虫', sprite: 'enemy_bomber', hp: 32, speed: 120, r: 18, dmg: 22, xp: 2, size: 40, behavior: 'bomber', coin: 0.08 },
  tank: { id: 'tank', name: '甲壳虫', sprite: 'enemy_tank', hp: 190, speed: 44, r: 26, dmg: 14, xp: 6, size: 62, behavior: 'tank', armor: 0.72, coin: 0.35 },
  elite: { id: 'elite', name: '精英守卫', sprite: 'enemy_elite', hp: 820, speed: 47, r: 38, dmg: 18, xp: 28, size: 88, behavior: 'elite', coin: 2.2 },
};

// 精英波召唤的杂兵组合
export const ELITE_WAVE = { elites: 2, adds: ['grunt', 'rusher', 'bomber'] };

// BOSS（15:00 虫后），三段式
export const BOSS = {
  id: 'queen',
  name: '虫后 · 涅墨西斯',
  sprite: 'boss_queen',
  hp: 80000,
  speed: 74,
  r: 88,
  dmg: 30,
  xp: 260,
  size: 220,
  coin: 150,
};

// ───────────────────────── 刷怪权重表（按分钟） ─────────────────────────
// 每项 [敌人id, 权重]
export const WAVE_TABLE = [
  { at: 0, list: [['grunt', 10], ['rusher', 2]] },
  { at: 1.0, list: [['grunt', 8], ['rusher', 5], ['splitter', 2]] },
  { at: 2.0, list: [['grunt', 7], ['rusher', 6], ['splitter', 3], ['shooter', 2]] },
  { at: 3.0, list: [['grunt', 6], ['rusher', 6], ['splitter', 4], ['shooter', 3], ['bomber', 2]] },
  { at: 5.0, list: [['grunt', 6], ['rusher', 6], ['splitter', 4], ['shooter', 3], ['bomber', 3], ['tank', 1]] },
  { at: 8.0, list: [['grunt', 6], ['rusher', 7], ['splitter', 5], ['shooter', 4], ['bomber', 4], ['tank', 2]] },
  { at: 11.0, list: [['grunt', 7], ['rusher', 8], ['splitter', 6], ['shooter', 5], ['bomber', 5], ['tank', 3]] },
];

export function waveListAt(minute) {
  let cur = WAVE_TABLE[0].list;
  for (const w of WAVE_TABLE) if (minute >= w.at) cur = w.list;
  return cur;
}

// ───────────────────────── 机体（局外解锁） ─────────────────────────
export const SHIPS = {
  recon: { id: 'recon', name: 'K-07 侦察机', sprite: 'player_recon', cost: 0, desc: '标准机体，机动性最好', mods: { hp: 0, speed: 0, dmg: 0 } },
  tank: { id: 'tank', name: 'A-12 装甲舰', sprite: 'player_tank', cost: 300, desc: '生命 +40，移动 -6%', mods: { hp: 40, speed: -0.06, dmg: 0 } },
  cruiser: { id: 'cruiser', name: 'N-90 巡洋舰', sprite: 'player_cruiser', cost: 800, desc: '伤害 +12%，生命 +15，移动 -4%', mods: { hp: 15, speed: -0.04, dmg: 0.12 } },
};
export const SHIP_ORDER = ['recon', 'tank', 'cruiser'];

// 局外永久升级（星币购买）
export const META_UPGRADES = [
  { id: 'dmg', name: '火力校准', desc: (lv) => `全局伤害 +2%/级（当前 +${lv * 2}%）`, maxLevel: 5, cost: (lv) => 120 + lv * 90, apply: (lv) => lv * 0.02 },
  { id: 'hp', name: '结构强化', desc: (lv) => `初始生命 +10/级（当前 +${lv * 10}）`, maxLevel: 5, cost: (lv) => 100 + lv * 80, apply: (lv) => lv * 10 },
  { id: 'speed', name: '引擎调校', desc: (lv) => `移动速度 +2%/级（当前 +${lv * 2}%）`, maxLevel: 5, cost: (lv) => 90 + lv * 70, apply: (lv) => lv * 0.02 },
];

// ───────────────────────── 配色 ─────────────────────────
export const C = {
  bg: '#05060d',
  panel: 'rgba(10,16,30,0.86)',
  panelEdge: '#2a4a72',
  cyan: '#5ee6ff',
  green: '#8affc1',
  magenta: '#ff6ec7',
  red: '#ff5d6c',
  gold: '#ffd166',
  purple: '#c39bff',
  white: '#eaf6ff',
  dim: '#7f93b0',
  xp: '#7dffb0',
};

// 拾取物定义
export const PICKUPS = {
  xp1: { sprite: null, color: '#7dffb0', value: 1, r: 9 },
  xp2: { sprite: null, color: '#5ee6ff', value: 5, r: 12 },
  xp3: { sprite: null, color: '#ffd166', value: 20, r: 15 },
  heart: { sprite: 'pickup_heart', value: 0, r: 16, label: '修复包' },
  magnet: { sprite: 'pickup_magnet', value: 0, r: 16, label: '磁力场' },
  bomb: { sprite: 'pickup_bomb', value: 0, r: 16, label: '湮灭弹' },
  coin: { sprite: 'pickup_coin', value: 1, r: 12, label: '星币' },
  chest: { sprite: 'pickup_coin', value: 0, r: 18, label: '补给箱' },
};