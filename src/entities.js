// 星蚀虫潮 · 实体层：玩家 / 敌人 AI / 弹幕 / 拾取 / 地雷 / 粒子 / 伤害结算
import {
  TAU, clamp, lerp, dist, dist2, angleTo, approach, rand, chance, pick, shuffle,
} from './core.js';
import { CONFIG, ENEMIES, BOSS, SHIPS, PASSIVES, WEAPONS, computeStats } from './data.js';

// ───────────────────────── 生成工具 ─────────────────────────
let eid = 1;
export const nextId = () => eid++;
export function resetIdCounter() { eid = 1; }

export function spawnParticle(game, o) {
  const list = game.particles;
  if (list.length > 1400) list.splice(0, list.length - 1400);
  list.push({
    x: o.x, y: o.y,
    vx: o.vx || 0, vy: o.vy || 0,
    life: o.life || 0.5, maxLife: o.life || 0.5,
    size: o.size || 12, grow: o.grow || 0,
    rot: o.rot || 0, vrot: o.vrot || 0,
    sprite: o.sprite || 'p_glow',
    color: o.color || null,
    add: o.add !== false,
    drag: o.drag === undefined ? 2.2 : o.drag,
    alpha: o.alpha === undefined ? 1 : o.alpha,
  });
}

export function spawnBurst(game, x, y, count, o = {}) {
  for (let i = 0; i < count; i++) {
    const a = game.rng.range(0, TAU);
    const sp = game.rng.range(o.speedMin || 40, o.speedMax || 260);
    spawnParticle(game, {
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: game.rng.range(o.lifeMin || 0.25, o.lifeMax || 0.6),
      size: game.rng.range(o.sizeMin || 8, o.sizeMax || 22),
      sprite: o.sprite || 'p_glow',
      color: o.color || null,
      grow: o.grow || 0,
      drag: o.drag,
    });
  }
}

export function spawnExplosion(game, x, y, scale = 1) {
  game.fx.push({ x, y, t: 0, life: 0.42, scale });
  spawnBurst(game, x, y, Math.round(8 * scale), {
    sprite: 'p_spark', speedMin: 60, speedMax: 320 * scale,
    lifeMin: 0.25, lifeMax: 0.55, sizeMin: 8, sizeMax: 20 * scale,
  });
  spawnBurst(game, x, y, Math.round(4 * scale), {
    sprite: 'p_smoke', speedMin: 10, speedMax: 90, lifeMin: 0.4, lifeMax: 0.9,
    sizeMin: 18, sizeMax: 44 * scale, add: false, alpha: 0.5,
  });
}

export function spawnNumber(game, x, y, text, color, crit = false) {
  if (game.numbers.length > 140) game.numbers.splice(0, game.numbers.length - 140);
  game.numbers.push({ x: x + rand(-6, 6), y, text, color, life: crit ? 0.9 : 0.65, crit });
}

// 命中冲击：扩散环 + 沿弹道反方向飞散的火花 + 一点亮芯（比"白斑"更像打中了东西）
export function spawnImpact(game, x, y, dir, color = '#dff6ff', strength = 1) {
  spawnParticle(game, {
    x, y, vx: 0, vy: 0, life: 0.17, size: 9 * strength, grow: 110 * strength,
    sprite: 'p_ring', color, add: true, drag: 0, alpha: 0.9,
  });
  const n = Math.round(3 + 2 * strength);
  for (let i = 0; i < n; i++) {
    const a = dir + Math.PI + rand(-0.9, 0.9);
    const sp = rand(90, 270) * strength;
    spawnParticle(game, {
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rand(0.1, 0.26), size: rand(5, 12) * strength,
      sprite: chance(0.5) ? 'p_spark' : 'p_magic', color, drag: 3.4,
    });
  }
  spawnParticle(game, {
    x, y, vx: 0, vy: 0, life: 0.09, size: 20 * strength,
    sprite: 'p_glow', color: '#ffffff', grow: -60, drag: 0, alpha: 0.85,
  });
}

export function spawnEnemy(game, typeId, x, y, opts = {}) {
  const def = ENEMIES[typeId];
  if (!def) return null;
  const minute = game.time / 60;
  const hpMul = opts.hpMul !== undefined ? opts.hpMul : CONFIG.spawn.hpMul(minute);
  const speedMul = CONFIG.spawn.speedMul(minute);
  const e = {
    id: nextId(), type: typeId, def,
    x, y, vx: 0, vy: 0,
    r: opts.r || def.r,
    hp: def.hp * hpMul * (opts.hpScale || 1),
    maxHp: def.hp * hpMul * (opts.hpScale || 1),
    dmg: def.dmg * CONFIG.spawn.dmgMul(minute),
    xp: def.xp,
    speed: def.speed * speedMul,
    sprite: def.sprite,
    size: opts.size || def.size,
    angle: 0, t: game.rng.range(0, 3), flash: 0, dead: false,
    hitCd: 0, droneCd: 0, splitLeft: typeId === 'splitter' ? 2 : 0,
    isBoss: !!opts.isBoss, isElite: typeId === 'elite',
    state: 'idle', stateT: 0, fuse: 0, phase: 0,
    coin: def.coin || 0, hitBy: 0, kbx: 0, kby: 0, critT: 0,
  };
  game.enemies.push(e);
  return e;
}

export function spawnBoss(game) {
  const def = BOSS;
  const angle = game.rng.range(0, TAU);
  const x = game.player.x + Math.cos(angle) * 620;
  const y = game.player.y + Math.sin(angle) * 620;
  const b = {
    id: nextId(), type: 'boss', def: { ...def, behavior: 'boss' },
    x, y, vx: 0, vy: 0, r: def.r, hp: def.hp, maxHp: def.hp,
    dmg: def.dmg, xp: def.xp, speed: def.speed, sprite: def.sprite, size: def.size,
    angle: 0, t: 0, flash: 0, dead: false, hitCd: 0, droneCd: 0,
    isBoss: true, isElite: true, phase: 0, state: 'idle', stateT: 0, fuse: 0,
    coin: def.coin, hitBy: 0, chargeDir: 0, name: def.name,
  };
  game.enemies.push(b);
  game.boss = b;
  return b;
}

export function spawnPickup(game, x, y, type, value = 0, opts = {}) {
  const p = {
    id: nextId(), x, y,
    vx: opts.vx !== undefined ? opts.vx : game.rng.range(-60, 60),
    vy: opts.vy !== undefined ? opts.vy : game.rng.range(-60, 60),
    type, value, t: 0, dead: false, pulled: false,
    r: type === 'heart' || type === 'magnet' || type === 'bomb' ? 15 : 9,
  };
  game.pickups.push(p);
  return p;
}

// ───────────────────────── 玩家 ─────────────────────────
export class Player {
  constructor(game, shipId = 'recon') {
    const ship = SHIPS[shipId] || SHIPS.recon;
    const meta = game.meta || {};
    this.ship = ship;
    this.shipMods = ship.mods;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0;
    this.angle = -Math.PI / 2;
    this.aim = -Math.PI / 2;
    this.hp = CONFIG.player.hp + ship.mods.hp + (meta.hp || 0);
    this.maxHp = this.hp;
    this.iframe = 0;
    this.hurtFlash = 0;
    this.xp = 0; this.level = 1; this.xpNext = CONFIG.xp.need(1);
    this.kills = 0;
    this.radius = CONFIG.player.r;
    this.t = 0;
    this.thruster = 0;
    // 冲刺状态
    this.dashCd = 0;
    this.dashCdMax = 2.6;
    this.dashT = 0;
    this.dashVX = 0;
    this.dashVY = 0;
    this.weapons = new Map();
    this.passives = new Map();
    this.stats = null;
    this.recompute();
    this.addWeapon('pulse', 1);
  }
  recompute() {
    const meta = this.meta_ || (this.meta_ = {});
    this.stats = computeStats(this.passives, meta);
    this.stats.damageMul *= (1 + (this.shipMods.dmg || 0)) * CONFIG.player.weaponDmgScale;
    const newMax = CONFIG.player.hp + this.shipMods.hp + this.stats.hpBonus;
    if (this.maxHp !== newMax) {
      const diff = newMax - this.maxHp;
      this.maxHp = newMax;
      if (diff > 0) this.hp += diff;
      this.hp = clamp(this.hp, 1, this.maxHp);
    }
    this.pickupRadius = CONFIG.player.pickupRadius * this.stats.pickupMul;
    this.speed = CONFIG.player.speed * (1 + (this.shipMods.speed || 0)) * this.stats.speedMul;
  }
  addWeapon(id, level = 1) {
    const rt = this.weapons.get(id);
    if (rt) rt.level = Math.min(WEAPONS[id].maxLevel, level);
    else this.weapons.set(id, { id, level, cd: 0.15, angle: 0, drones: [] });
  }
  addPassive(id) {
    const lv = Math.min(PASSIVES[id].maxLevel, (this.passives.get(id) || 0) + 1);
    this.passives.set(id, lv);
    this.recompute();
  }
  update(dt, game) {
    this.t += dt;
    this.iframe = Math.max(0, this.iframe - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    // 回复
    if (this.stats.regen > 0 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + this.stats.regen * dt);

    // 冲刺（Space / Shift）：短距离高速位移 + 短暂无敌，用于在虫潮里脱身
    const inp = game.input;
    let mx = 0, my = 0;
    if (inp) {
      if (inp.left) mx -= 1;
      if (inp.right) mx += 1;
      if (inp.up) my -= 1;
      if (inp.downKey) my += 1;
    }
    // 自动对局机器人接管（无头测试 / 演示）
    if (game.botMove) { mx = game.botMove.x; my = game.botMove.y; }
    const len = Math.hypot(mx, my);
    if (len > 0) { mx /= len; my /= len; }

    this.dashCd = Math.max(0, this.dashCd - dt);
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.x += this.dashVX * dt;
      this.y += this.dashVY * dt;
      if (chance(dt * 60)) {
        spawnParticle(game, {
          x: this.x, y: this.y, vx: rand(-40, 40), vy: rand(-40, 40),
          life: 0.28, size: rand(16, 30), sprite: 'p_trace', color: '#5ee6ff', add: true, alpha: 0.7,
        });
      }
      // 冲刺期间不再按常规速度移动
      this.thruster = 1;
      this.updateAimAndThrust(game, dt, mx, my, len);
      return;
    }
    const wantDash =
      (game.input && typeof game.input.pressed === 'function' &&
        (game.input.pressed('Space') || game.input.pressed('ShiftLeft') || game.input.pressed('ShiftRight'))) ||
      !!game.botDash;
    if (wantDash && this.dashCd <= 0) {
      const dx = len > 0 ? mx : Math.cos(this.aim);
      const dy = len > 0 ? my : Math.sin(this.aim);
      this.dashT = 0.16;
      this.dashCd = this.dashCdMax;
      this.iframe = Math.max(this.iframe, 0.34);
      const burst = this.speed * 4.2;
      this.dashVX = dx * burst;
      this.dashVY = dy * burst;
      this.vx = dx * this.speed;
      this.vy = dy * this.speed;
      game.audio.play('zap', { volume: 0.45, rate: 1.3 });
      spawnBurst(game, this.x, this.y, 12, { sprite: 'p_trace', color: '#5ee6ff', speedMin: 60, speedMax: 220, sizeMin: 12, sizeMax: 26 });
      return;
    }

    const targetVx = mx * this.speed;
    const targetVy = my * this.speed;
    const accel = 1 - Math.pow(0.0001, dt);
    this.vx = lerp(this.vx, targetVx, accel);
    this.vy = lerp(this.vy, targetVy, accel);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.thruster = clamp(Math.hypot(this.vx, this.vy) / this.speed, 0, 1);
    this.updateAimAndThrust(game, dt, mx, my, len);
  }

  // 朝向与推进器特效（普通移动与冲刺共用）
  updateAimAndThrust(game, dt, mx, my, len) {
    const target = game.nearestEnemy(this.x, this.y, 1500);
    if (target) this.aim = angleTo(this.x, this.y, target.x, target.y);
    else if (len > 0) this.aim = Math.atan2(my, mx);
    let da = this.aim - this.angle;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    this.angle += da * Math.min(1, dt * 12);
    if (this.thruster > 0.1 && chance(dt * 40)) {
      const back = this.angle + Math.PI;
      spawnParticle(game, {
        x: this.x + Math.cos(back) * 14, y: this.y + Math.sin(back) * 14,
        vx: Math.cos(back) * rand(40, 90) + this.vx * 0.2,
        vy: Math.sin(back) * rand(40, 90) + this.vy * 0.2,
        life: rand(0.12, 0.3), size: rand(6, 12), sprite: 'p_glow',
        color: '#5ee6ff', drag: 1.4,
      });
    }
  }
  takeDamage(game, amount) {
    if (this.iframe > 0) return false;
    this.hp -= amount;
    this.iframe = CONFIG.player.hitIframe;
    this.hurtFlash = 1;
    game.stats.hitsTaken = (game.stats.hitsTaken || 0) + 1;
    game.stats.damageTaken = (game.stats.damageTaken || 0) + amount;
    game.addShake(7);
    game.addFlash(0.5);
    game.audio.play('hurt', { volume: 0.8 });
    spawnBurst(game, this.x, this.y, 10, { sprite: 'p_spark', color: '#ff5d6c', speedMin: 60, speedMax: 240, sizeMin: 6, sizeMax: 14 });
    if (this.hp <= 0) {
      this.hp = 0;
      game.onPlayerDeath();
      return true;
    }
    return false;
  }
}

// ───────────────────────── 经验 / 升级 ─────────────────────────
export function gainXp(game, value) {
  const p = game.player;
  p.xp += value;
  game.stats.xpGained += value;
  while (p.xp >= p.xpNext) {
    p.xp -= p.xpNext;
    p.level++;
    p.xpNext = CONFIG.xp.need(p.level);
    game.pendingLevels++;
    // 升级时小额回血，缓解虫潮里的持续消耗
    p.hp = Math.min(p.maxHp, p.hp + 4);
    game.audio.play('levelup', { volume: 0.55 });
    spawnBurst(game, p.x, p.y, 18, { sprite: 'p_star', color: '#ffd166', speedMin: 80, speedMax: 260, sizeMin: 10, sizeMax: 24 });
  }
}

// ───────────────────────── 伤害结算 ─────────────────────────
export function damageEnemy(game, e, raw, opts = {}) {
  if (e.dead) return 0;
  const armor = e.def && e.def.armor ? e.def.armor : 1;
  let amount = raw * armor;
  let crit = false;
  if (opts.canCrit !== false && game.player) {
    const cc = game.player.stats.critChance;
    if (cc > 0 && game.rng.chance(cc)) { amount *= game.player.stats.critMul; crit = true; }
  }
  e.hp -= amount;
  e.flash = opts.big ? 0.2 : 0.15;
  if (crit) e.critT = 0.22;
  // 击退：子弹命中会把小怪推一下，大怪/BOSS 免疫（用速度冲量，在 updateEnemies 里衰减）
  if (opts.kb && !e.isBoss) {
    const dir = opts.dir || 0;
    const resist = e.isElite ? 0.25 : 1;
    e.kbx = (e.kbx || 0) + Math.cos(dir) * opts.kb * resist;
    e.kby = (e.kby || 0) + Math.sin(dir) * opts.kb * resist;
  }
  game.stats.damage += amount;
  if (opts.number !== false) {
    spawnNumber(game, e.x, e.y - (e.r || 12), Math.round(amount), crit ? '#ffd166' : '#eaf6ff', crit);
  }
  if (e.hp <= 0) killEnemy(game, e, opts);
  return amount;
}

export function killEnemy(game, e, opts = {}) {
  if (e.dead) return;
  e.dead = true;
  const p = game.player;
  p.kills++;
  game.stats.kills++;
  // 经验碎片
  const gemCount = e.isBoss ? 12 : e.isElite ? 5 : 1;
  const gemValue = Math.max(1, Math.round(e.xp / gemCount));
  for (let i = 0; i < gemCount; i++) {
    const a = game.rng.range(0, TAU);
    const sp = gemCount > 1 ? game.rng.range(30, 130) : 0;
    const val = gemCount > 1 ? gemValue : e.xp;
    const type = val >= 20 ? 'xp3' : val >= 5 ? 'xp2' : 'xp1';
    spawnPickup(game, e.x, e.y, type, val, {
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
    });
  }
  // 星币掉落
  if (e.isBoss) {
    for (let i = 0; i < 10; i++) spawnPickup(game, e.x + rand(-60, 60), e.y + rand(-60, 60), 'coin', 1);
  } else if (game.rng.chance(e.coin)) {
    spawnPickup(game, e.x, e.y, 'coin', 1);
  }
  // 掉落补给
  const dropChance = e.isElite ? 1 : e.type === 'tank' ? 0.2 : 0.035;
  if (game.rng.chance(dropChance)) {
    const kinds = ['heart', 'magnet', 'bomb'];
    spawnPickup(game, e.x, e.y, pick(kinds), 0);
  }
  // 特效 / 声音
  const scale = e.isBoss ? 4.5 : e.isElite ? 2.2 : e.size > 55 ? 1.5 : 1;
  spawnExplosion(game, e.x, e.y, scale);
  if (e.isBoss) {
    game.audio.play('explosion_big', { volume: 1 });
    game.addShake(22);
    game.onBossDefeated(e);
  } else if (e.isElite) {
    game.audio.play('explosion_big', { volume: 0.7 });
    game.addShake(11);
  } else {
    game.audio.play('explosion', { volume: 0.5 });
    if (e.size > 55) game.addShake(3);
  }
  // 分裂虫死亡时分裂
  if (e.type === 'splitter' && e.splitLeft > 0 && opts.noSplit !== true) {
    for (let i = 0; i < 2; i++) {
      const a = game.rng.range(0, TAU);
      const child = spawnEnemy(game, 'grunt', e.x + Math.cos(a) * 22, e.y + Math.sin(a) * 22, {
        hpScale: 0.7, size: 30, r: 13,
      });
      if (child) child.speed *= 1.15;
    }
  }
  // 自爆虫死亡爆炸（对玩家与周围敌人造成伤害）
  if (e.type === 'bomber') explodeBomber(game, e, true);
}

export function explodeBomber(game, e, onDeath = false) {
  const radius = 96;
  const dmg = e.dmg * 1.6;
  spawnExplosion(game, e.x, e.y, 2.2);
  game.addShake(6);
  game.audio.play('explosion', { volume: 0.7 });
  if (!onDeath) damageEnemy(game, e, e.maxHp, { number: false, noSplit: true });
  const p = game.player;
  if (dist2(p.x, p.y, e.x, e.y) < (radius + p.radius) * (radius + p.radius)) p.takeDamage(game, dmg);
  // 波及其他敌人
  const near = game.hash.query(e.x, e.y, radius, game._q);
  for (const o of near) {
    if (o === e || o.dead) continue;
    damageEnemy(game, o, dmg * 0.5, { number: false, canCrit: false });
  }
}

export function areaDamage(game, x, y, radius, dmg, exclude = null) {
  const out = game.hash.query(x, y, radius, game._q2);
  for (const e of out) {
    if (e === exclude || e.dead) continue;
    damageEnemy(game, e, dmg, { number: radius > 100 });
  }
  return out.length;
}

// ───────────────────────── 敌人更新 ─────────────────────────
export function updateEnemies(game, dt) {
  const p = game.player;
  const list = game.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.critT = Math.max(0, (e.critT || 0) - dt);
    e.hitCd = Math.max(0, e.hitCd - dt);
    e.droneCd = Math.max(0, e.droneCd - dt);
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    e.angle = Math.atan2(dy, dx) + Math.PI / 2; // 精灵朝上，转到朝向玩家

    switch (e.def.behavior) {
      case 'chase':
        e.vx = nx * e.speed; e.vy = ny * e.speed;
        break;
      case 'rusher': {
        const cycle = e.t % 1.7;
        if (cycle < 1.15) {
          e.vx = nx * e.speed * 0.55; e.vy = ny * e.speed * 0.55;
          if (cycle < 0.25) { e.vx *= 0.3; e.vy *= 0.3; }
        } else {
          e.vx = nx * e.speed * 2.2; e.vy = ny * e.speed * 2.2;
        }
        break;
      }
      case 'splitter':
        e.vx = nx * e.speed; e.vy = ny * e.speed;
        break;
      case 'tank':
        e.vx = nx * e.speed; e.vy = ny * e.speed;
        break;
      case 'shooter': {
        const keep = 320;
        if (d > keep + 40) { e.vx = nx * e.speed; e.vy = ny * e.speed; }
        else if (d < keep - 40) { e.vx = -nx * e.speed; e.vy = -ny * e.speed; }
        else { e.vx *= 0.9; e.vy *= 0.9; }
        if (e.t > 1.2) {
          e.stateT -= dt;
          if (e.stateT <= 0) {
            e.stateT = 1.9;
            fireEnemyBullet(game, e, p.x, p.y, 300, e.dmg * 0.85);
          }
        }
        break;
      }
      case 'bomber': {
        e.vx = nx * e.speed; e.vy = ny * e.speed;
        if (d < 110 || e.fuse > 0) {
          e.fuse += dt;
          e.vx *= 0.35; e.vy *= 0.35;
          if (e.fuse > 0.7) { explodeBomber(game, e, false); }
        }
        break;
      }
      case 'elite': {
        e.vx = nx * e.speed; e.vy = ny * e.speed;
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.stateT = 2.8;
          const n = 10;
          const base = game.rng.range(0, TAU);
          for (let k = 0; k < n; k++) {
            const a = base + (k / n) * TAU;
            fireEnemyBulletDir(game, e, a, 250, e.dmg * 0.6);
          }
          game.audio.play('shoot_big', { volume: 0.35 });
          if (game.rng.chance(0.5)) {
            for (let k = 0; k < 2; k++) {
              const a = game.rng.range(0, TAU);
              spawnEnemy(game, p.level > 12 ? 'rusher' : 'grunt', e.x + Math.cos(a) * 70, e.y + Math.sin(a) * 70);
            }
          }
        }
        break;
      }
      case 'boss': updateBoss(game, e, dt, nx, ny, d);
        break;
      default:
        e.vx = nx * e.speed; e.vy = ny * e.speed;
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;
    // 命中击退冲量（快速衰减）
    if (e.kbx || e.kby) {
      e.x += e.kbx * dt;
      e.y += e.kby * dt;
      const kd = Math.pow(0.0009, dt);
      e.kbx *= kd;
      e.kby *= kd;
      if (Math.abs(e.kbx) < 1) e.kbx = 0;
      if (Math.abs(e.kby) < 1) e.kby = 0;
    }

    // 接触伤害
    if (e.hitCd <= 0 && d < e.r + p.radius) {
      e.hitCd = 0.6;
      p.takeDamage(game, e.dmg);
      const kx = nx * 12, ky = ny * 12;
      p.vx -= kx; p.vy -= ky;
    }
    // 脱战清理
    if (!e.isBoss && d > CONFIG.despawnRadius) e.dead = true;
  }
}

function updateBoss(game, b, dt, nx, ny, d) {
  const p = game.player;
  const ratio = b.hp / b.maxHp;
  const nextPhase = ratio < 0.33 ? 2 : ratio < 0.66 ? 1 : 0;
  if (nextPhase !== b.phase) {
    b.phase = nextPhase;
    b.state = 'idle'; b.stateT = 0;
    game.addShake(18);
    game.addFlash(0.8);
    game.audio.play('boss_warn', { volume: 0.9 });
    spawnBurst(game, b.x, b.y, 40, { sprite: 'p_spark', color: '#ff6ec7', speedMin: 120, speedMax: 460, sizeMin: 10, sizeMax: 26 });
  }
  b.stateT -= dt;
  if (b.state === 'idle') {
    b.vx = nx * b.speed; b.vy = ny * b.speed;
    if (b.stateT <= 0) {
      b.state = b.phase === 0 ? 'barrage' : game.rng.chance(0.5) ? 'dash' : 'barrage';
      b.stateT = b.state === 'dash' ? 1.4 : 0.1;
      if (b.state === 'dash') b.chargeDir = Math.atan2(p.y - b.y, p.x - b.x);
    }
  } else if (b.state === 'barrage') {
    b.vx *= 0.9; b.vy *= 0.9;
    if (b.stateT <= 0) {
      const n = 12 + b.phase * 6;
      const base = game.rng.range(0, TAU);
      for (let k = 0; k < n; k++) {
        const a = base + (k / n) * TAU;
        fireEnemyBulletDir(game, b, a, 230 + b.phase * 40, b.dmg * 0.55);
      }
      game.audio.play('shoot_big', { volume: 0.6 });
      if (b.phase >= 2 && game.rng.chance(0.7)) {
        for (let k = 0; k < 3; k++) {
          const a = game.rng.range(0, TAU);
          spawnEnemy(game, 'rusher', b.x + Math.cos(a) * 90, b.y + Math.sin(a) * 90);
        }
      }
      b.state = 'idle';
      b.stateT = Math.max(1.1, 2.4 - b.phase * 0.5);
    }
  } else if (b.state === 'dash') {
    if (b.stateT > 0.9) {
      // 蓄力
      b.vx = -nx * 12; b.vy = -ny * 12;
    } else if (b.stateT > 0) {
      b.vx = Math.cos(b.chargeDir) * 620;
      b.vy = Math.sin(b.chargeDir) * 620;
      spawnParticle(game, { x: b.x, y: b.y, vx: rand(-40, 40), vy: rand(-40, 40), life: 0.3, size: 34, sprite: 'p_smoke', alpha: 0.4, add: false });
    } else {
      b.state = 'idle';
      b.stateT = 0.6;
      game.addShake(10);
    }
  }
}

// ───────────────────────── 弹幕 ─────────────────────────
export function fireEnemyBullet(game, e, tx, ty, speed, dmg) {
  fireEnemyBulletDir(game, e, angleTo(e.x, e.y, tx, ty), speed, dmg);
}

export function fireEnemyBulletDir(game, e, angle, speed, dmg) {
  if (game.ebullets.length > 500) return;
  game.ebullets.push({
    x: e.x, y: e.y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    r: 8, dmg, life: 6, angle, dead: false, size: 20,
  });
}

export function updateBullets(game, dt) {
  const list = game.bullets;
  const hash = game.hash;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.dead) continue;
    b.life -= dt;
    if (b.life <= 0) { b.dead = true; continue; }
    // 追踪
    if (b.homing) {
      const t = b.target && !b.target.dead ? b.target : game.nearestEnemy(b.x, b.y, 900);
      b.target = t;
      if (t) {
        const want = angleTo(b.x, b.y, t.x, t.y);
        let cur = Math.atan2(b.vy, b.vx);
        let da = want - cur;
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        const maxTurn = b.turn * dt;
        cur += clamp(da, -maxTurn, maxTurn);
        const sp = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(cur) * sp;
        b.vy = Math.sin(cur) * sp;
      }
      // 尾迹
      if (chance(dt * 30)) {
        spawnParticle(game, {
          x: b.x, y: b.y, vx: rand(-20, 20), vy: rand(-20, 20),
          life: 0.3, size: 12, sprite: 'p_smoke', alpha: 0.4, add: false,
        });
      }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle = Math.atan2(b.vy, b.vx);

    const hits = hash.query(b.x, b.y, b.r + 6, game._q);
    for (let k = 0; k < hits.length; k++) {
      const e = hits[k];
      if (e.dead || b.hit.indexOf(e.id) >= 0) continue;
      b.hit.push(e.id);
      const dir = b.angle;
      damageEnemy(game, e, b.dmg, { dir, kb: b.splash ? 190 : 75, big: !!b.splash });
      spawnImpact(game, b.x, b.y, dir, b.splash ? '#ffd166' : '#dff6ff', b.splash ? 1.5 : 1);
      game.audio.play('impact', { volume: 0.25 });
      if (b.splash) {
        areaDamage(game, e.x, e.y, b.splash, b.dmg * 0.6, e);
        spawnExplosion(game, e.x, e.y, 0.9);
        game.addShake(2);
      }
      if (b.pierce > 0) b.pierce--;
      else { b.dead = true; break; }
    }
  }
}

export function updateEBullets(game, dt) {
  const p = game.player;
  const list = game.ebullets;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.dead) continue;
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0) { b.dead = true; continue; }
    const rr = b.r + p.radius;
    if (dist2(b.x, b.y, p.x, p.y) < rr * rr) {
      b.dead = true;
      p.takeDamage(game, b.dmg);
      spawnBurst(game, b.x, b.y, 5, { sprite: 'p_spark', color: '#ff5d6c', speedMin: 40, speedMax: 180, sizeMin: 6, sizeMax: 14 });
    }
  }
}

// ───────────────────────── 地雷 ─────────────────────────
export function updateMines(game, dt) {
  const list = game.mines;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (m.dead) continue;
    m.t += dt;
    m.armed = m.t > 0.15;
    let trigger = m.t >= m.fuse;
    if (!trigger && m.armed) {
      const near = game.hash.query(m.x, m.y, m.radius * 0.65, game._q);
      if (near.length) trigger = true;
    }
    if (trigger) {
      m.dead = true;
      spawnExplosion(game, m.x, m.y, m.radius / 90);
      game.addShake(6);
      game.audio.play('explosion', { volume: 0.6 });
      areaDamage(game, m.x, m.y, m.radius, m.dmg);
      spawnParticle(game, { x: m.x, y: m.y, vx: 0, vy: 0, life: 0.4, size: m.radius * 2, sprite: 'p_ring', color: '#ffb85e', add: true, grow: 120 });
    }
  }
}

// ───────────────────────── 拾取物 ─────────────────────────
export function updatePickups(game, dt) {
  const p = game.player;
  const basePull = Math.max(p.pickupRadius, 300);
  const autoVacuum = game.pickups.length > 320;
  for (let i = 0; i < game.pickups.length; i++) {
    const it = game.pickups[i];
    if (it.dead) continue;
    it.t += dt;
    const dx = p.x - it.x, dy = p.y - it.y;
    const d = Math.hypot(dx, dy) || 1;
    if (it.t > 0.2 && (d < basePull || it.pulled || autoVacuum)) {
      it.pulled = true;
      // 距离越近吸得越快；远距离用缓慢漂移保证经验不会滞留在远处
      const sp = d < p.pickupRadius ? 760 : 120 + (1 - d / basePull) * 420;
      it.vx = (dx / d) * sp;
      it.vy = (dy / d) * sp;
    }
    it.x += it.vx * dt;
    it.y += it.vy * dt;
    if (!it.pulled) {
      it.vx *= Math.pow(0.02, dt);
      it.vy *= Math.pow(0.02, dt);
    }
    if (d < 22) { it.dead = true; collectPickup(game, it); }
    if (it.t > 240) it.dead = true;
  }
}

export function collectPickup(game, it) {
  const p = game.player;
  if (it.type === 'heart') {
    const heal = Math.round(p.maxHp * 0.28);
    p.hp = Math.min(p.maxHp, p.hp + heal);
    spawnNumber(game, p.x, p.y - 32, '+' + heal, '#8affc1');
    game.audio.play('pickup_item', { volume: 0.7 });
  } else if (it.type === 'magnet') {
    for (const o of game.pickups) o.pulled = true;
    spawnNumber(game, p.x, p.y - 32, '磁力全吸', '#7dd3fc');
    game.audio.play('pickup_item', { volume: 0.7 });
  } else if (it.type === 'bomb') {
    game.screenBomb();
  } else if (it.type === 'coin') {
    game.coinsRun += it.value || 1;
    game.audio.play('coin', { volume: 0.5, vary: false });
  } else {
    gainXp(game, it.value);
    game.audio.play(chance(0.35) ? 'pickup_xp2' : 'pickup_xp', { volume: 0.28 });
    spawnParticle(game, { x: p.x, y: p.y, vx: 0, vy: 0, life: 0.25, size: 26, sprite: 'p_glow', color: '#7dffb0', grow: 40 });
  }
}

// ───────────────────────── 粒子 / 数字 / 爆炸帧 ─────────────────────────
export function updateEffects(game, dt) {
  const pl = game.particles;
  for (let i = 0; i < pl.length; i++) {
    const p = pl[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const k = Math.pow(0.0015, dt * (p.drag || 2.2) / 2.2);
    p.vx *= k; p.vy *= k;
    p.rot += p.vrot * dt;
    if (p.grow) p.size += p.grow * dt;
  }
  const nl = game.numbers;
  for (let i = 0; i < nl.length; i++) {
    nl[i].life -= dt;
    nl[i].y -= 34 * dt;
  }
  const fl = game.fx;
  for (let i = 0; i < fl.length; i++) {
    fl[i].t += dt;
    if (fl[i].t > fl[i].life) fl[i].t = -1;
  }
}

// 就地压缩数组（移除 dead / 过期的元素）
export function compactAll(game) {
  compact(game.enemies, (e) => !e.dead);
  compact(game.bullets, (b) => !b.dead);
  compact(game.ebullets, (b) => !b.dead);
  compact(game.pickups, (p) => !p.dead);
  compact(game.mines, (m) => !m.dead);
  compact(game.particles, (p) => p.life > 0);
  compact(game.numbers, (n) => n.life > 0);
  compact(game.fx, (f) => f.t >= 0);
  if (game.boss && game.boss.dead) game.boss = null;
}

function compact(arr, keep) {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (keep(v)) arr[w++] = v;
  }
  arr.length = w;
}