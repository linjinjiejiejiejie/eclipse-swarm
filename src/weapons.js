// 星蚀虫潮 · 武器开火逻辑（6 把武器各自的攻击方式）
import { TAU, angleTo, clamp, rand, dist, dist2 } from './core.js';
import { WEAPONS } from './data.js';
import { damageEnemy, spawnParticle, spawnExplosion, areaDamage, spawnImpact } from './entities.js';

export function makeBullet(game, o) {
  const p = game.player;
  const b = {
    x: o.x, y: o.y, vx: o.vx, vy: o.vy,
    r: o.r || 6,
    dmg: o.dmg * p.stats.damageMul,
    life: o.life || 1.4,
    pierce: o.pierce || 0,
    homing: !!o.homing,
    turn: o.turn || 0,
    target: o.target || null,
    splash: o.splash || 0,
    sprite: o.sprite || 'bullet_pulse',
    size: o.size || 26,
    angle: Math.atan2(o.vy, o.vx),
    dead: false,
    hit: [],
  };
  game.bullets.push(b);
  return b;
}

export function updateWeapons(game, dt) {
  const p = game.player;
  for (const [id, rt] of p.weapons) {
    const w = WEAPONS[id];
    if (!w) continue;
    const st = w.levels[Math.min(rt.level, w.maxLevel) - 1];
    if (id === 'orbit') { updateOrbit(game, p, rt, st, dt); continue; }
    rt.cd -= dt;
    if (rt.cd > 0) continue;
    rt.cd = Math.max(0.08, st.cd / Math.max(0.2, p.stats.attackSpeedMul));
    switch (id) {
      case 'pulse': firePulse(game, p, st); break;
      case 'spread': fireSpread(game, p, st); break;
      case 'arc': fireArc(game, p, st); break;
      case 'nova': fireNova(game, p, st); break;
      case 'missile': fireMissile(game, p, st); break;
      default: break;
    }
  }
}

function aimAngle(game, p) {
  const t = game.nearestEnemy(p.x, p.y, 1200);
  if (t) return angleTo(p.x, p.y, t.x, t.y);
  return p.angle;
}

function firePulse(game, p, st) {
  const base = aimAngle(game, p);
  const n = st.count;
  for (let i = 0; i < n; i++) {
    const spread = n === 1 ? 0 : (i - (n - 1) / 2) * 0.1;
    const a = base + spread;
    const bx = p.x + Math.cos(a) * 18;
    const by = p.y + Math.sin(a) * 18;
    makeBullet(game, {
      x: bx, y: by,
      vx: Math.cos(a) * st.speed, vy: Math.sin(a) * st.speed,
      dmg: st.dmg, r: 7, pierce: st.pierce, life: 1.5,
      sprite: 'bullet_pulse', size: st.size,
    });
    spawnParticle(game, {
      x: bx, y: by, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60,
      life: 0.12, size: 18, sprite: 'p_glow', color: '#5ee6ff',
    });
  }
  game.audio.play('shoot', { volume: 0.32 });
}

function fireSpread(game, p, st) {
  const base = aimAngle(game, p);
  const total = (st.spreadDeg * Math.PI) / 180;
  for (let i = 0; i < st.count; i++) {
    const t = st.count === 1 ? 0.5 : i / (st.count - 1);
    const a = base - total / 2 + total * t + rand(-0.02, 0.02);
    makeBullet(game, {
      x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16,
      vx: Math.cos(a) * st.speed * rand(0.92, 1.08),
      vy: Math.sin(a) * st.speed * rand(0.92, 1.08),
      dmg: st.dmg, r: 6, pierce: st.pierce, life: 0.9,
      sprite: 'bullet_spread', size: st.size,
    });
  }
  game.audio.play('shoot', { volume: 0.3, rate: 0.9 });
}

function fireArc(game, p, st) {
  const first = game.nearestEnemy(p.x, p.y, 520);
  if (!first) return;
  const points = [{ x: p.x, y: p.y }];
  let cur = { x: p.x, y: p.y };
  let target = first;
  const hit = new Set();
  let remaining = st.chains;
  while (target && remaining-- > 0) {
    hit.add(target.id);
    points.push({ x: target.x, y: target.y });
    damageEnemy(game, target, st.dmg);
    spawnBurstSpark(game, target.x, target.y);
    cur = target;
    // 找下一个最近且未命中的目标
    const near = game.hash.query(cur.x, cur.y, st.range, game._q);
    let best = null, bestD = Infinity;
    for (const e of near) {
      if (e.dead || hit.has(e.id)) continue;
      const d = dist2(cur.x, cur.y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    target = best;
  }
  game.arcs.push({ points, life: 0.18, maxLife: 0.18, color: '#c39bff' });
  game.audio.play('arc', { volume: 0.4 });
}

function spawnBurstSpark(game, x, y) {
  spawnImpact(game, x, y, rand(0, TAU), '#c39bff', 0.9);
}

function fireNova(game, p, st) {
  const n = st.count || 1;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    const x = p.x + Math.cos(a) * (i === 0 ? 0 : 26);
    const y = p.y + Math.sin(a) * (i === 0 ? 0 : 26);
    game.mines.push({
      x, y, t: 0, fuse: st.fuse, radius: st.radius,
      dmg: st.dmg * p.stats.damageMul, armed: false, dead: false,
    });
    spawnParticle(game, { x, y, vx: 0, vy: 0, life: 0.3, size: 26, sprite: 'p_ring', color: '#ffb85e', grow: 30 });
  }
  game.audio.play('two_tone', { volume: 0.3 });
}

function fireMissile(game, p, st) {
  const base = aimAngle(game, p);
  for (let i = 0; i < st.count; i++) {
    const a = base + (i - (st.count - 1) / 2) * 0.6 + rand(-0.08, 0.08);
    makeBullet(game, {
      x: p.x, y: p.y,
      vx: Math.cos(a) * st.speed, vy: Math.sin(a) * st.speed,
      dmg: st.dmg, r: 9, pierce: 0, life: 4.5,
      homing: true, turn: st.turn, splash: st.splash,
      sprite: 'bullet_missile', size: st.size,
    });
  }
  game.audio.play('shoot_big', { volume: 0.3, rate: 1.1 });
}

// 环绕无人机：持续存在，绕玩家旋转，接触造成伤害
function updateOrbit(game, p, rt, st, dt) {
  if (!rt.drones || rt.drones.length !== st.count) {
    rt.drones = [];
    for (let i = 0; i < st.count; i++) {
      rt.drones.push({ a: (i / st.count) * TAU, x: p.x, y: p.y, hit: new Map() });
    }
  }
  rt.angle = (rt.angle || 0) + st.spin * dt;
  const dmg = st.dmg * p.stats.damageMul;
  for (let i = 0; i < rt.drones.length; i++) {
    const d = rt.drones[i];
    const a = rt.angle + (i / rt.drones.length) * TAU;
    d.x = p.x + Math.cos(a) * st.radius;
    d.y = p.y + Math.sin(a) * st.radius;
    const near = game.hash.query(d.x, d.y, 24, game._q);
    for (const e of near) {
      if (e.dead) continue;
      const k = d.hit.get(e.id) || 0;
      if (game.time - k < st.hitCd) continue;
      d.hit.set(e.id, game.time);
      const dir = Math.atan2(e.y - d.y, e.x - d.x);
      damageEnemy(game, e, dmg, { dir, kb: 40 });
      spawnImpact(game, e.x, e.y, dir, '#8affc1', 0.8);
    }
  }
}