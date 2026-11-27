// 星蚀虫潮 · localStorage 存档
const KEY = 'eclipse_swarm_save_v1';

export function defaultSave() {
  return {
    version: 1,
    coins: 0,
    ship: 'recon',
    unlocks: { tank: false, cruiser: false },
    meta: { dmg: 0, hp: 0, speed: 0 },
    best: { time: 0, kills: 0, level: 0 },
    stats: { runs: 0, kills: 0, coinsEarned: 0 },
    settings: { sfx: 0.7, music: 0.45, sfxOn: true, musicOn: true },
  };
}

function hasStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch (e) {
    return false;
  }
}

export function loadSave() {
  const base = defaultSave();
  if (!hasStorage()) return base;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const data = JSON.parse(raw);
    // 浅合并，兼容旧版本缺字段
    return {
      ...base,
      ...data,
      unlocks: { ...base.unlocks, ...(data.unlocks || {}) },
      meta: { ...base.meta, ...(data.meta || {}) },
      best: { ...base.best, ...(data.best || {}) },
      stats: { ...base.stats, ...(data.stats || {}) },
      settings: { ...base.settings, ...(data.settings || {}) },
    };
  } catch (e) {
    return base;
  }
}

export function writeSave(data) {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    /* 隐私模式等场景静默失败 */
  }
}

export function resetSave() {
  if (!hasStorage()) return;
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
}

export function coinsForRun(timeSec, kills, level) {
  const base = Math.floor(timeSec / 20) * 2; // 每 20 秒 2 币
  const killBonus = Math.floor(kills / 25);
  const levelBonus = level * 2;
  return Math.max(0, base + killBonus + levelBonus);
}