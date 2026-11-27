// 星蚀虫潮 · 自动对局 AI（无头验证 / 演示模式共用）
import { clamp, dist } from './core.js';

export function botThink(game) {
  const p = game.player;
  let fx = 0, fy = 0;
  if (!game.botMove) return;
  const enemies = game.enemies;
  let nearestD = 1e9;
  // 排斥附近的敌人
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.dead) continue;
    const dx = e.x - p.x, dy = e.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < nearestD) nearestD = d;
    if (d < 320) {
      const w = (320 - d) / 320;
      fx -= (dx / d) * w * w * 5;
      fy -= (dy / d) * w * w * 5;
    }
  }
  // 危险时优先逃生，不再贪拾取物
  const panic = nearestD < 110;
  if (!panic) {
    // 吸引到最近的拾取物
    let best = null, bd = 1e9;
    for (let i = 0; i < game.pickups.length; i++) {
      const it = game.pickups[i];
      if (it.dead) continue;
      const d = dist(p.x, p.y, it.x, it.y);
      if (d < bd) { bd = d; best = it; }
    }
    if (best && bd < 700) {
      const dx = best.x - p.x, dy = best.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const w = Math.min(1.6, 380 / (d + 40));
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }
  // 切向绕行：被包围时沿着虫群边缘滑动，而不是直挺挺后退被顶死
  const mag = Math.hypot(fx, fy);
  if (mag > 0.5) {
    const tx = -fy / mag, ty = fx / mag;
    const sign = p.vx * tx + p.vy * ty >= 0 ? 1 : -1;
    const t = Math.min(1.1, mag * 0.8);
    fx += tx * sign * t;
    fy += ty * sign * t;
  }
  // 离出生点太远时回拉
  const home = Math.hypot(p.x, p.y);
  if (home > 2400) {
    fx -= (p.x / home) * 1.4;
    fy -= (p.y / home) * 1.4;
  }
  const l = Math.hypot(fx, fy);
  if (l > 0.01) { fx /= l; fy /= l; } else { fx = 0; fy = 0; }
  game.botMove.x = fx;
  game.botMove.y = fy;
  // 被贴身时用冲刺脱身
  game.botDash = nearestD < 125 && p.dashCd <= 0;
}

// 机器人升级选择：优先新武器，其次升级已有武器，最后被动
export function botChoose(game) {
  const ch = game.rollChoices(3);
  if (!ch.length) return null;
  // 简单评分
  const score = (c) => {
    const wCount = game.player.weapons.size;
    if (c.kind === 'weapon') {
      if (c.evolved) return 96;
      if (c.isNew) return wCount < 2 ? 100 : 52; // 前两把武器优先拿新的，之后专注升级
      return 92;
    }
    if (c.kind === 'passive') return c.isNew ? 62 : 55 + c.level;
    return 10;
  };
  let best = ch[0], bs = -1;
  for (const c of ch) {
    const s = score(c);
    if (s > bs) { bs = s; best = c; }
  }
  return best;
}