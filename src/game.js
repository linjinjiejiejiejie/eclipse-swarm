// 星蚀虫潮 · 一局对局规则：世界状态 / 刷怪导演 / 碰撞网格 / 升级三选一 / 结算事件
import {
  TAU, clamp, lerp, dist, dist2, angleTo, rand, chance, pick, shuffle, SpatialHash, RNG,
} from './core.js';
import {
  CONFIG, WEAPONS, WEAPON_ORDER, PASSIVES, PASSIVE_ORDER, ENEMIES, BOSS, ELITE_WAVE, SHIPS,
  waveListAt, META_UPGRADES,
} from './data.js';
import {
  Player, spawnEnemy, spawnBoss, spawnPickup, spawnParticle, spawnBurst, spawnExplosion,
  updateEnemies, updateBullets, updateEBullets, updateMines, updatePickups, updateEffects,
  compactAll, damageEnemy, areaDamage, gainXp, resetIdCounter,
} from './entities.js';
import { updateWeapons } from './weapons.js';

export class Game {
  constructor({ audio, seed = 0, meta = null, shipId = 'recon' }) {
    this.audio = audio;
    this.seed = seed;
    this.metaSave = meta || { dmg: 0, hp: 0, speed: 0 };
    this.shipId = shipId;
    this.meta = {
      dmg: (this.metaSave.dmg || 0) * 0.02,
      hp: (this.metaSave.hp || 0) * 10,
      speed: (this.metaSave.speed || 0) * 0.02,
    };
    this.hash = new SpatialHash(90);
    this._q = [];
    this._q2 = [];
    this._tmp = [];
    this.reset();
  }

  reset() {
    resetIdCounter();
    this.rng = new RNG(this.seed || ((Math.random() * 1e9) | 0));
    this.time = 0;
    this.state = 'playing';
    this.ended = null;
    this.bossSpawned = false;
    this.boss = null;
    this.pendingLevels = 0;
    this.eliteIdx = 0;
    this.spawnAcc = 0;
    this.spawnTimer = 1.2;
    this.announce = null;
    this.coinsRun = 0;
    this.flash = 0;
    this.intensity = 0;
    this.shakeAmount = 0;
    this.enemies = [];
    this.bullets = [];
    this.ebullets = [];
    this.pickups = [];
    this.mines = [];
    this.particles = [];
    this.numbers = [];
    this.fx = [];
    this.arcs = [];
    this.stats = { kills: 0, damage: 0, xpGained: 0 };
    this.player = new Player(this, this.shipId);
    this.player.x = 0;
    this.player.y = 0;
    // 相机由外部注入（Node 无头模拟时可以为 null）
    if (!this.camera) this.camera = null;
  }

  // ── 世界查询 ──
  nearestEnemy(x, y, maxDist = 1200) {
    let best = null;
    let bestD = maxDist * maxDist;
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      const d = dist2(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }
  enemiesInRadius(x, y, r) {
    return this.hash.query(x, y, r, this._tmp);
  }
  addShake(v) {
    this.shakeAmount = Math.min(30, this.shakeAmount + v);
    if (this.camera) this.camera.kick(v);
  }
  addFlash(v) { this.flash = Math.min(1, Math.max(this.flash, v)); }

  // ── 主更新 ──
  update(dt) {
    if (this.state !== 'playing') return;
    this.time += dt;
    const p = this.player;

    // 重建碰撞网格（敌人）
    this.hash.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead) this.hash.insert(e, e.r);
    }

    this.flash = Math.max(0, this.flash - dt * 2.6);
    p.update(dt, this);
    updateWeapons(this, dt);
    updateEnemies(this, dt);
    updateBullets(this, dt);
    updateEBullets(this, dt);
    updateMines(this, dt);
    updatePickups(this, dt);
    updateEffects(this, dt);
    this.updateArcs(dt);
    this.updateDirector(dt);
    compactAll(this);

    this.intensity = clamp(this.time / CONFIG.runDuration * 0.75 + this.enemies.length / CONFIG.maxEnemies * 0.35, 0, 1);
    if (this.audio && this.audio.setIntensity) this.audio.setIntensity(this.intensity);

    if (this.boss) this.state = 'playing';
    if (p.hp <= 0 && !this.ended) this.onPlayerDeath();
    if (this.time >= CONFIG.runDuration && !this.bossSpawned) {
      // 极端情况：时间到但 boss 未出现
      this.spawnBossNow();
    }
  }

  updateArcs(dt) {
    const list = this.arcs;
    for (let i = 0; i < list.length; i++) {
      list[i].life -= dt;
    }
    let w = 0;
    for (let i = 0; i < list.length; i++) if (list[i].life > 0) list[w++] = list[i];
    list.length = w;
  }

  // ── 刷怪导演 ──
  updateDirector(dt) {
    const minute = this.time / 60;
    // 精英波
    while (this.eliteIdx < CONFIG.eliteTimes.length && this.time >= CONFIG.eliteTimes[this.eliteIdx]) {
      this.spawnEliteWave();
      this.eliteIdx++;
    }
    // BOSS
    if (!this.bossSpawned && this.time >= CONFIG.bossTime) {
      this.spawnBossNow();
      return;
    }
    if (this.bossSpawned) {
      // BOSS 战期间只缓慢补充杂兵
      this.spawnAcc += 1.6 * dt;
      while (this.spawnAcc >= 1 && this.enemies.length < 150) {
        this.spawnAcc -= 1;
        this.spawnSingle(['grunt', 'rusher', 'bomber']);
      }
      return;
    }
    // 常规刷怪：按速率累积，每满 1 只生成一只；30% 概率成簇出现
    const rate = CONFIG.spawn.rate(minute);
    this.spawnAcc += rate * dt;
    let guard = 0;
    while (this.spawnAcc >= 1 && this.enemies.length < CONFIG.maxEnemies && guard++ < 40) {
      this.spawnAcc -= 1;
      if (this.rng.chance(0.32)) this.spawnCluster(this.rng.int(3, 6), null);
      else this.spawnSingle(null);
    }
    if (this.spawnAcc > 8) this.spawnAcc = 8; // 防止卡顿后爆发生成
  }

  spawnCluster(n, forced) {
    const a = this.rng.range(0, TAU);
    const radius = CONFIG.spawnRadius + this.rng.range(0, 160);
    const cx = this.player.x + Math.cos(a) * radius;
    const cy = this.player.y + Math.sin(a) * radius;
    const table = forced ? null : waveListAt(this.time / 60);
    for (let i = 0; i < n; i++) {
      const type = forced ? this.rng.pick(forced) : this.weightedType(table);
      spawnEnemy(this, type, cx + this.rng.range(-100, 100), cy + this.rng.range(-100, 100));
    }
  }

  spawnSingle(forced) {
    const a = this.rng.range(0, TAU);
    const radius = CONFIG.spawnRadius + this.rng.range(0, 140);
    const table = forced ? null : waveListAt(this.time / 60);
    const type = forced ? this.rng.pick(forced) : this.weightedType(table);
    return spawnEnemy(this, type, this.player.x + Math.cos(a) * radius, this.player.y + Math.sin(a) * radius);
  }

  weightedType(table) {
    let total = 0;
    for (let i = 0; i < table.length; i++) total += table[i][1];
    let r = this.rng.next() * total;
    for (let i = 0; i < table.length; i++) {
      r -= table[i][1];
      if (r <= 0) return table[i][0];
    }
    return table[0][0];
  }

  spawnEliteWave() {
    const a = this.rng.range(0, TAU);
    const radius = CONFIG.spawnRadius * 0.9;
    const cx = this.player.x + Math.cos(a) * radius;
    const cy = this.player.y + Math.sin(a) * radius;
    for (let i = 0; i < ELITE_WAVE.elites; i++) {
      spawnEnemy(this, 'elite', cx + this.rng.range(-80, 80), cy + this.rng.range(-80, 80));
    }
    for (let i = 0; i < 7; i++) {
      const t = this.rng.pick(ELITE_WAVE.adds);
      spawnEnemy(this, t, cx + this.rng.range(-200, 200), cy + this.rng.range(-200, 200));
    }
    this.addShake(10);
    this.audio.play('boss_warn', { volume: 0.55 });
    this.announce = { text: '精英波来袭', t: 2.4, color: '#ff6ec7' };
  }

  spawnBossNow() {
    this.bossSpawned = true;
    this.boss = spawnBoss(this);
    this.addShake(20);
    this.addFlash(0.9);
    this.audio.play('boss_warn', { volume: 1 });
    this.announce = { text: '虫后 · 涅墨西斯 降临', t: 3.4, color: '#ff5d6c' };
  }

  // ── 事件 ──
  onPlayerDeath() {
    if (this.ended) return;
    this.ended = 'dead';
    this.state = 'over';
    this.addShake(26);
    this.addFlash(1);
    spawnExplosion(this, this.player.x, this.player.y, 3.2);
    this.audio.play('explosion_big', { volume: 1 });
    this.audio.setIntensity(0);
  }

  onBossDefeated(boss) {
    if (this.ended) return;
    this.ended = 'victory';
    this.state = 'over';
    this.addShake(26);
    this.addFlash(1);
    this.audio.play('levelup', { volume: 1 });
    this.audio.setIntensity(0);
  }

  screenBomb() {
    const p = this.player;
    this.addFlash(0.9);
    this.addShake(18);
    this.audio.play('bomb', { volume: 0.9 });
    spawnParticle(this, { x: p.x, y: p.y, vx: 0, vy: 0, life: 0.6, size: 80, sprite: 'p_ring', color: '#5ee6ff', grow: 1400, drag: 0 });
    const near = this.hash.query(p.x, p.y, 760, this._q2);
    const dmg = 260 + p.level * 14;
    for (const e of near) damageEnemy(this, e, dmg, { number: false });
    for (let i = 0; i < 16; i++) {
      const a = rand(0, TAU);
      spawnExplosion(this, p.x + Math.cos(a) * rand(60, 620), p.y + Math.sin(a) * rand(60, 620), rand(0.6, 1.6));
    }
  }

  // ── 升级三选一 ──
  // 返回 3 个候选；kind: 'weapon' | 'passive' | 'heal'
  rollChoices(count = 3) {
    const p = this.player;
    const pool = [];
    const ownedWeapons = p.weapons.size;
    // 武器：新武器（槽位未满时）或升级
    for (const id of WEAPON_ORDER) {
      const rt = p.weapons.get(id);
      const w = WEAPONS[id];
      if (!rt) {
        if (ownedWeapons < 6) pool.push({ kind: 'weapon', id, weight: ownedWeapons < 3 ? 3.2 : 1.6 });
      } else if (rt.level < w.maxLevel) {
        pool.push({ kind: 'weapon', id, weight: 2.4 });
      }
    }
    // 被动
    for (const id of PASSIVE_ORDER) {
      const lv = p.passives.get(id) || 0;
      const def = PASSIVES[id];
      if (lv < def.maxLevel) pool.push({ kind: 'passive', id, weight: lv === 0 ? 1.5 : 1.9, level: lv });
    }
    if (pool.length === 0) {
      pool.push({ kind: 'heal', id: 'heal', weight: 1 });
    }
    // 加权抽取不重复
    const chosen = [];
    const work = pool.slice();
    while (chosen.length < count && work.length > 0) {
      let total = 0;
      for (const c of work) total += c.weight;
      let r = this.rng.next() * total;
      let idx = work.length - 1;
      for (let i = 0; i < work.length; i++) {
        r -= work[i].weight;
        if (r <= 0) { idx = i; break; }
      }
      chosen.push(work.splice(idx, 1)[0]);
    }
    return chosen.map((c) => this.describeChoice(c));
  }

  describeChoice(c) {
    const p = this.player;
    if (c.kind === 'weapon') {
      const w = WEAPONS[c.id];
      const rt = p.weapons.get(c.id);
      const nextLevel = rt ? rt.level + 1 : 1;
      const st = w.levels[nextLevel - 1];
      const evolved = !!(st && st.evolved);
      const parts = [`伤害 ${Math.round(st.dmg)}`];
      if (st.cd !== undefined) parts.push(`冷却 ${st.cd.toFixed(2)}s`);
      if (st.hitCd !== undefined) parts.push(`触碰间隔 ${st.hitCd.toFixed(2)}s`);
      if (st.count !== undefined) parts.push(`数量 ${st.count}`);
      if (st.chains !== undefined) parts.push(`连锁 ${st.chains}`);
      if (st.radius !== undefined) parts.push(`半径 ${st.radius}`);
      if (st.splash !== undefined) parts.push(`爆炸 ${st.splash}`);
      return {
        kind: 'weapon', id: c.id,
        name: rt ? `${w.name} Lv.${nextLevel}` : w.name,
        evolvedName: w.evolvedName,
        evolved,
        icon: rt ? w.icon : w.icon,
        color: w.color,
        level: nextLevel,
        isNew: !rt,
        desc: w.desc,
        detail: parts.join(' · '),
      };
    }
    if (c.kind === 'passive') {
      const def = PASSIVES[c.id];
      const nextLevel = (p.passives.get(c.id) || 0) + 1;
      return {
        kind: 'passive', id: c.id,
        name: `${def.name} Lv.${nextLevel}`,
        icon: def.icon, color: def.color,
        level: nextLevel,
        isNew: nextLevel === 1,
        desc: def.desc(nextLevel),
        detail: `被动 · 上限 ${def.maxLevel} 级`,
      };
    }
    return {
      kind: 'heal', id: 'heal', name: '应急修复',
      icon: 'pickup_heart', color: '#8affc1', level: 0, isNew: false,
      desc: '立即回复 45% 最大生命', detail: '恢复类',
    };
  }

  applyChoice(ch) {
    const p = this.player;
    if (ch.kind === 'weapon') {
      const rt = p.weapons.get(ch.id);
      if (rt) {
        rt.level = Math.min(WEAPONS[ch.id].maxLevel, rt.level + 1);
        if (WEAPONS[ch.id].levels[rt.level - 1].evolved) {
          this.audio.play('levelup', { volume: 0.9 });
          this.addFlash(0.4);
          this.addShake(8);
        }
      } else {
        p.addWeapon(ch.id, 1);
      }
    } else if (ch.kind === 'passive') {
      p.addPassive(ch.id);
    } else if (ch.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.45);
    }
    this.pendingLevels--;
    this.audio.play('select', { volume: 0.5 });
  }
}

export { CONFIG, WEAPONS, PASSIVES };