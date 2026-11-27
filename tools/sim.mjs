// 星蚀虫潮 · Node 端无头模拟（不开浏览器，纯逻辑层验证 + 数值体检）
// 用法： node tools/sim.mjs [--secs 900] [--seed 7] [--runs 1] [--ship recon] [--god] [--verbose]
import { Game } from '../src/game.js';
import { botThink, botChoose } from '../src/bot.js';
import { CONFIG } from '../src/data.js';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const SECS = Number(arg('--secs', CONFIG.runDuration));
const SEED = Number(arg('--seed', 7));
const RUNS = Number(arg('--runs', 1));
const SHIP = arg('--ship', 'recon');
const GOD = argv.includes('--god');
const VERBOSE = argv.includes('--verbose');

const silentAudio = {
  play() {}, init() {}, startMusic() {}, stopMusic() {},
  setIntensity() {}, setSfxVolume() {}, setMusicVolume() {},
  setSfxEnabled() {}, setMusicEnabled() {}, ready: false,
};

function runOne(seed) {
  const g = new Game({ audio: silentAudio, seed, meta: { dmg: 0, hp: 0, speed: 0 }, shipId: SHIP });
  g.input = { left: false, right: false, up: false, downKey: false, pressed: () => false };
  g.botMove = { x: 0, y: 0 };
  if (GOD) {
    // 无敌模式：只用于验证后期内容（BOSS / 15 分钟结算 / 无崩溃）
    g.player.takeDamage = () => false;
    g.player.hp = 99999;
  }
  const step = 1 / 60;
  const maxFrames = Math.ceil(SECS / step);
  const timeline = [];
  let frames = 0;
  let levelUps = 0;
  const t0 = performance.now();
  for (let i = 0; i < maxFrames; i++) {
    botThink(g);
    g.update(step);
    while (g.pendingLevels > 0) {
      const ch = botChoose(g);
      if (!ch) { g.pendingLevels = 0; break; }
      g.applyChoice(ch);
      levelUps++;
    }
    frames++;
    if (i % 1800 === 0) {
      timeline.push({
        t: +g.time.toFixed(0), lv: g.player.level, kills: g.player.kills,
        hp: Math.round(g.player.hp), en: g.enemies.length,
        dmg: Math.round(g.stats.damage), bullets: g.bullets.length,
        particles: g.particles.length, pickups: g.pickups.length,
        hits: g.stats.hitsTaken || 0,
      });
    }
    if (g.ended) break;
  }
  const ms = performance.now() - t0;
  const p = g.player;
  return {
    seed, frames, levelUps, ms: Math.round(ms),
    fpsEquiv: Math.round(frames / (ms / 1000)),
    ended: g.ended, time: +g.time.toFixed(1), level: p.level, kills: p.kills,
    hp: Math.round(p.hp), maxHp: Math.round(p.maxHp),
    damage: Math.round(g.stats.damage),
    hitsTaken: g.stats.hitsTaken || 0,
    damageTaken: Math.round(g.stats.damageTaken || 0),
    weapons: [...p.weapons].map(([id, rt]) => id + ':' + rt.level),
    passives: [...p.passives].map(([id, lv]) => id + ':' + lv),
    enemiesLeft: g.enemies.length, xpLeft: p.xp + '/' + p.xpNext,
    timeline,
  };
}

let totalFrames = 0, totalMs = 0;
const results = [];
for (let r = 0; r < RUNS; r++) {
  const res = runOne(SEED + r);
  results.push(res);
  totalFrames += res.frames;
  totalMs += res.ms;
}

for (const r of results) {
  console.log(`\n=== seed ${r.seed} · ship ${SHIP} ===`);
  console.log(`  结局: ${r.ended || '存活至结束'}  时间 ${r.time}s  等级 ${r.level}  击杀 ${r.kills}`);
  console.log(`  生命 ${r.hp}/${r.maxHp}  总伤害 ${r.damage.toLocaleString()}  受伤 ${r.hitsTaken} 次 / ${r.damageTaken.toLocaleString()} 点  升级 ${r.levelUps} 次`);
  console.log(`  武器: ${r.weapons.join('  ')}`);
  console.log(`  被动: ${r.passives.join('  ')}`);
  console.log(`  性能: ${r.frames} 帧 / ${r.ms}ms → 约 ${r.fpsEquiv} 帧/秒单核`);
  if (VERBOSE) {
    console.log('  时间线:');
    for (const row of r.timeline) {
      console.log(`    ${String(row.t).padStart(4)}s  Lv${String(row.lv).padStart(2)}  击杀${String(row.kills).padStart(4)}  HP${String(row.hp).padStart(4)}  受伤${String(row.hits).padStart(3)}  敌人${String(row.en).padStart(4)}  伤害${row.dmg}`);
    }
  }
}
console.log(`\n合计 ${RUNS} 局 / ${totalFrames} 帧 / ${Math.round(totalMs)}ms`);

// 断言：跑满一局不能崩，且玩家必须有成长
const bad = results.filter((r) => !r.ended && r.time < Math.min(SECS, CONFIG.runDuration) - 2);
if (bad.length) {
  console.error('\n[FAIL] 有对局未正常结束：' + bad.map((b) => b.seed).join(','));
  process.exit(1);
}
const noGrow = results.filter((r) => r.level < 5);
if (noGrow.length) {
  console.error('\n[FAIL] 等级成长异常：' + JSON.stringify(noGrow.map((r) => ({ seed: r.seed, lv: r.level }))));
  process.exit(1);
}
console.log('\n[PASS] 无头模拟通过：对局可正常结束，成长曲线正常。');