// 星蚀虫潮 · 资源清单（图片 / 字体）
const S = 'assets/sprites/';
const B = 'assets/bg/';

export const IMAGE_MANIFEST = {
  bg_tile: B + 'bg_tile.png',

  player_recon: S + 'player_recon.png',
  player_tank: S + 'player_tank.png',
  player_cruiser: S + 'player_cruiser.png',

  enemy_grunt: S + 'enemy_grunt.png',
  enemy_rusher: S + 'enemy_rusher.png',
  enemy_splitter: S + 'enemy_splitter.png',
  enemy_shooter: S + 'enemy_shooter.png',
  enemy_bomber: S + 'enemy_bomber.png',
  enemy_tank: S + 'enemy_tank.png',
  enemy_elite: S + 'enemy_elite.png',
  boss_queen: S + 'boss_queen.png',
  boss_worm: S + 'boss_worm.png',

  bullet_pulse: S + 'bullet_pulse.png',
  bullet_spread: S + 'bullet_spread.png',
  bullet_enemy: S + 'bullet_enemy.png',
  bullet_missile: S + 'bullet_missile.png',
  bullet_shard: S + 'bullet_shard.png',

  pickup_heart: S + 'pickup_heart.png',
  pickup_magnet: S + 'pickup_magnet.png',
  pickup_bomb: S + 'pickup_bomb.png',
  pickup_coin: S + 'pickup_coin.png',

  fx_shield: S + 'fx_shield.png',
  fx_star: S + 'fx_star.png',
  fx_spark: S + 'fx_spark.png',
  fx_cursor: S + 'fx_cursor.png',

  meteor_big: S + 'meteor_big.png',
  meteor_med: S + 'meteor_med.png',
  meteor_small: S + 'meteor_small.png',

  p_glow: S + 'p_glow.png',
  p_light: S + 'p_light.png',
  p_star: S + 'p_star.png',
  p_spark: S + 'p_spark.png',
  p_smoke: S + 'p_smoke.png',
  p_trace: S + 'p_trace.png',
  p_magic: S + 'p_magic.png',
  p_flare: S + 'p_flare.png',
  p_ring: S + 'p_ring.png',
  p_drone: S + 'bullet_shard.png',
  p_arc: S + 'p_magic.png',
};

// 爆炸动画 20 帧
for (let i = 0; i < 20; i++) {
  IMAGE_MANIFEST['fire_' + String(i).padStart(2, '0')] = S + 'fire_' + String(i).padStart(2, '0') + '.png';
}

export const FONT_MANIFEST = [
  { family: 'Kenney Future', url: 'assets/fonts/kenney_future.ttf' },
  { family: 'Kenney Future Narrow', url: 'assets/fonts/kenney_future_narrow.ttf' },
];