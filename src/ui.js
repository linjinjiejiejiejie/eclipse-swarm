// 星蚀虫潮 · 界面层：主菜单 / HUD / 升级三选一 / 暂停 / 结算 / 机库 / 图鉴 / 设置
import { LOGIC_W as W, LOGIC_H as H, TAU, clamp, cutRect, roundRect, glowText } from './core.js';
import { C, WEAPONS, WEAPON_ORDER, PASSIVES, PASSIVE_ORDER, ENEMIES, SHIPS, SHIP_ORDER, META_UPGRADES, CONFIG } from './data.js';

const FONT = '"Kenney Future", "Microsoft YaHei", "PingFang SC", sans-serif';

function font(size, weight = '700') { return `${weight} ${size}px ${FONT}`; }

// 通用按钮：登记到 app.uiButtons，返回是否 hover
export function button(app, o) {
  const { id, x, y, w, h, label, sub = null, color = C.cyan, disabled = false, size = 24 } = o;
  const m = app.mouse;
  const hover = !disabled && m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
  app.uiButtons.push({ id, x, y, w, h, disabled });
  const ctx = app.view.ctx;
  const c = disabled ? '#41506a' : hover ? '#ffffff' : color;
  ctx.save();
  cutRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = hover ? 'rgba(30,60,96,0.85)' : 'rgba(9,16,30,0.82)';
  ctx.fill();
  ctx.lineWidth = hover ? 2 : 1.2;
  ctx.strokeStyle = disabled ? '#2a3446' : hover ? color : 'rgba(94,230,255,0.4)';
  if (hover) { ctx.shadowColor = color; ctx.shadowBlur = 16; }
  ctx.stroke();
  ctx.shadowBlur = 0;
  // 左侧高亮条
  ctx.fillStyle = disabled ? '#2a3446' : color;
  ctx.fillRect(x + 1.5, y + 10, 3, h - 20);
  ctx.fillStyle = c;
  ctx.font = font(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ty = sub ? y + h / 2 - 8 : y + h / 2;
  ctx.fillText(label, x + w / 2, ty);
  if (sub) {
    ctx.font = font(13, '400');
    ctx.fillStyle = hover ? 'rgba(231,246,255,0.85)' : C.dim;
    ctx.fillText(sub, x + w / 2, y + h / 2 + 14);
  }
  ctx.restore();
  return hover;
}

function panel(ctx, x, y, w, h, alpha = 0.9) {
  cutRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = `rgba(8,14,26,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(94,230,255,0.32)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // 四角装饰
  ctx.strokeStyle = 'rgba(94,230,255,0.85)';
  ctx.lineWidth = 2.4;
  const L = 22;
  const seg = (sx, sy, dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + dx, sy);
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy + dy);
    ctx.stroke();
  };
  seg(x + 2, y + 2, L, L);
  ctx.save();
  ctx.translate(x + w - 2, y + 2);
  ctx.scale(-1, 1);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.moveTo(0, 0); ctx.lineTo(0, L); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(x + 2, y + h - 2);
  ctx.scale(1, -1);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.moveTo(0, 0); ctx.lineTo(0, L); ctx.stroke();
  ctx.restore();
}

function icon(app, key, x, y, size, color = null) {
  const ctx = app.view.ctx;
  const img = app.assets.img(key);
  ctx.save();
  if (color) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
  }
  if (img) ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
  else {
    ctx.fillStyle = color || C.cyan;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.35, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────── HUD ─────────────────────────
export function drawHUD(app) {
  const ctx = app.view.ctx;
  const g = app.game;
  const p = g.player;
  // 顶部时间
  const timeStr = fmt(g.time);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(38);
  ctx.fillStyle = C.white;
  ctx.shadowColor = C.cyan;
  ctx.shadowBlur = 18;
  ctx.fillText(timeStr, W / 2, 42);
  ctx.shadowBlur = 0;
  // 进度条：本局还剩多少 / 共 15 分钟
  const prog = clamp(g.time / CONFIG.runDuration, 0, 1);
  const barW = 420, barX = W / 2 - barW / 2, barY = 68;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, barX, barY, barW, 4, 2);
  ctx.fill();
  ctx.fillStyle = C.cyan;
  ctx.fillRect(barX, barY, barW * prog, 4);
  // 精英/BOSS 时间刻度
  for (const t of CONFIG.eliteTimes) {
    const x = barX + (t / CONFIG.runDuration) * barW;
    ctx.fillStyle = 'rgba(255,110,199,0.8)';
    ctx.fillRect(x - 1, barY - 2, 2, 8);
  }
  // 经验条
  const xpR = clamp(p.xp / p.xpNext, 0, 1);
  const xw = 760, xx = W / 2 - xw / 2, xy = 84;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, xx, xy, xw, 12, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(125,255,176,0.9)';
  roundRect(ctx, xx, xy, Math.max(2, xw * xpR), 12, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,255,176,0.5)';
  ctx.lineWidth = 1;
  roundRect(ctx, xx, xy, xw, 12, 6);
  ctx.stroke();
  // 等级
  ctx.font = font(20);
  ctx.fillStyle = C.xp;
  ctx.textAlign = 'center';
  ctx.fillText('LV ' + p.level, W / 2, xy + 26);
  ctx.restore();

  // 左上：击杀 / 时间倍率
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(20, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('击杀', 28, 34);
  ctx.font = font(30);
  ctx.fillStyle = C.white;
  ctx.fillText(String(p.kills), 28, 68);
  ctx.font = font(16, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('星币 ' + g.coinsRun, 28, 96);
  ctx.restore();

  // 右上：机体 / 设置提示
  ctx.save();
  ctx.textAlign = 'right';
  ctx.font = font(18, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText(p.ship.name, W - 28, 34);
  ctx.font = font(14, '400');
  ctx.fillText('ESC 暂停 · M 静音', W - 28, 58);
  // 武器格
  let wx = W - 28;
  const wy = 96;
  for (const id of WEAPON_ORDER) {
    const rt = p.weapons.get(id);
    if (!rt) continue;
    wx -= 46;
    const w = WEAPONS[id];
    ctx.save();
    cutRect(ctx, wx, wy - 22, 40, 40, 8);
    ctx.fillStyle = 'rgba(8,16,30,0.7)';
    ctx.fill();
    ctx.strokeStyle = rt.level >= 5 ? '#ffd166' : 'rgba(94,230,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    icon(app, w.icon, wx + 20, wy - 2, 26, w.color);
    ctx.save();
    ctx.textAlign = 'right';
    ctx.font = font(12);
    ctx.fillStyle = rt.level >= 5 ? '#ffd166' : C.dim;
    ctx.fillText(rt.level >= 5 ? 'MAX' : 'Lv' + rt.level, wx + 38, wy + 15);
    ctx.restore();
  }
  ctx.restore();

  // 左下：生命条
  const hx = 28, hy = H - 62, hw = 300, hh = 20;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  cutRect(ctx, hx, hy, hw, hh, 7);
  ctx.fill();
  const hpR = clamp(p.hp / p.maxHp, 0, 1);
  const hpColor = hpR > 0.5 ? C.green : hpR > 0.25 ? C.gold : C.red;
  ctx.fillStyle = hpColor;
  ctx.shadowColor = hpColor;
  ctx.shadowBlur = 12;
  cutRect(ctx, hx, hy, Math.max(4, hw * hpR), hh, 7);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  cutRect(ctx, hx, hy, hw, hh, 7);
  ctx.stroke();
  ctx.font = font(15);
  ctx.fillStyle = '#06131f';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(Math.ceil(p.hp) + ' / ' + Math.round(p.maxHp), hx + 10, hy + hh / 2 + 1);
  // 冲刺冷却
  const dashR = p.dashCd > 0 ? 1 - p.dashCd / p.dashCdMax : 1;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  roundRect(ctx, hx, hy + hh + 8, 120, 6, 3);
  ctx.fill();
  ctx.fillStyle = dashR >= 1 ? C.cyan : 'rgba(94,230,255,0.45)';
  roundRect(ctx, hx, hy + hh + 8, Math.max(3, 120 * dashR), 6, 3);
  ctx.fill();
  ctx.font = font(12, '400');
  ctx.fillStyle = dashR >= 1 ? C.cyan : C.dim;
  ctx.fillText(dashR >= 1 ? '冲刺就绪 [SPACE]' : '冲刺充能中', hx + 130, hy + hh + 11);
  // 被动小图标
  let px = hx;
  ctx.textAlign = 'left';
  for (const id of PASSIVE_ORDER) {
    const lv = p.passives.get(id) || 0;
    if (!lv) continue;
    const def = PASSIVES[id];
    icon(app, def.icon, px + 12, hy - 22, 20, def.color);
    ctx.font = font(11);
    ctx.fillStyle = def.color;
    ctx.fillText('x' + lv, px + 24, hy - 14);
    px += 44;
  }
  ctx.restore();

  // BOSS 血条
  if (g.boss && !g.boss.dead) {
    const bw = 640, bx = W / 2 - bw / 2, by = 118;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, bx, by, bw, 18, 9);
    ctx.fill();
    const r = clamp(g.boss.hp / g.boss.maxHp, 0, 1);
    const grd = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grd.addColorStop(0, '#ff5d6c');
    grd.addColorStop(1, '#ff9f43');
    ctx.fillStyle = grd;
    roundRect(ctx, bx, by, Math.max(3, bw * r), 18, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,93,108,0.8)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, bx, by, bw, 18, 9);
    ctx.stroke();
    ctx.font = font(16);
    ctx.fillStyle = C.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(g.boss.name || '虫后 · 涅墨西斯', W / 2, by + 9);
    ctx.restore();
  }

  // 播报
  if (g.announce && g.announce.t > 0) {
    const a = clamp(g.announce.t, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = font(44);
    ctx.fillStyle = g.announce.color;
    ctx.shadowColor = g.announce.color;
    ctx.shadowBlur = 26;
    ctx.fillText(g.announce.text, W / 2, H * 0.32);
    ctx.restore();
  }
}

function fmt(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ───────────────────────── 主菜单 ─────────────────────────
export function drawMenu(app) {
  const ctx = app.view.ctx;
  const t = app.anim;
  // 标题
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleY = 176;
  ctx.font = font(96);
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#ff6ec7';
  ctx.fillText('星蚀虫潮', W / 2 - 4, titleY + 3);
  ctx.fillStyle = '#5ee6ff';
  ctx.fillText('星蚀虫潮', W / 2 + 4, titleY - 3);
  ctx.globalAlpha = 1;
  ctx.shadowColor = C.cyan;
  ctx.shadowBlur = 40;
  ctx.fillStyle = C.white;
  ctx.fillText('星蚀虫潮', W / 2, titleY);
  ctx.shadowBlur = 0;
  ctx.font = font(24, '400');
  ctx.fillStyle = C.cyan;
  ctx.letterSpacing = '6px';
  ctx.fillText('E C L I P S E   S W A R M', W / 2, titleY + 74);
  ctx.letterSpacing = '0px';
  ctx.font = font(15, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('深空采矿无人机 K-07 · 在虫潮中活到最后', W / 2, titleY + 108);
  ctx.restore();

  const bx = W / 2 - 170, bw = 340;
  let by = 340;
  const hovered = [];
  hovered.push(button(app, { id: 'start', x: bx, y: by, w: bw, h: 62, label: '开 始 游 戏', sub: '15 分钟生存 · 自动开火', color: C.cyan, size: 26 }));
  by += 76;
  hovered.push(button(app, { id: 'hangar', x: bx, y: by, w: bw, h: 54, label: '机 库 / 永 久 强 化', sub: `星币 ${app.save.coins}`, color: C.gold, size: 20 }));
  by += 66;
  hovered.push(button(app, { id: 'codex', x: bx, y: by, w: bw, h: 54, label: '图 鉴', color: C.purple, size: 20 }));
  by += 66;
  hovered.push(button(app, { id: 'settings', x: bx, y: by, w: bw, h: 54, label: '设 置', color: C.green, size: 20 }));
  by += 66;
  hovered.push(button(app, { id: 'credits', x: bx, y: by, w: bw, h: 46, label: '制作与素材来源', color: C.dim, size: 16 }));

  // 记录
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = font(16, '400');
  ctx.fillStyle = C.dim;
  const best = app.save.best;
  ctx.fillText(`最佳记录：存活 ${fmt(best.time)} · 击杀 ${best.kills} · 等级 ${best.level}`, W / 2, H - 66);
  ctx.font = font(13, '400');
  ctx.fillStyle = 'rgba(127,147,176,0.7)';
  ctx.fillText('WASD / 方向键 移动 · SPACE 冲刺 · 自动锁敌 · 1/2/3 选择升级 · ESC 暂停', W / 2, H - 38);
  ctx.restore();
}

// ───────────────────────── 升级三选一 ─────────────────────────
export function drawLevelUp(app) {
  const ctx = app.view.ctx;
  const g = app.game;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(52);
  ctx.fillStyle = C.xp;
  ctx.shadowColor = C.xp;
  ctx.shadowBlur = 30;
  ctx.fillText('等 级 提 升', W / 2, 130);
  ctx.shadowBlur = 0;
  ctx.font = font(18, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText(`Lv.${g.player.level}　选择一项强化（按 1 / 2 / 3 或点击）`, W / 2, 176);
  ctx.restore();

  const cards = app.choices;
  const cw = 300, ch = 340, gap = 34;
  const totalW = cards.length * cw + (cards.length - 1) * gap;
  let cx = W / 2 - totalW / 2;
  const cy = 250;
  app.levelCardRects = [];
  cards.forEach((c, i) => {
    const hover = app.levelSel === i;
    app.levelCardRects.push({ x: cx, y: cy, w: cw, h: ch, index: i });
    ctx.save();
    cutRect(ctx, cx, cy, cw, ch, 20);
    const grd = ctx.createLinearGradient(cx, cy, cx, cy + ch);
    grd.addColorStop(0, hover ? 'rgba(26,48,78,0.98)' : 'rgba(9,16,30,0.96)');
    grd.addColorStop(1, 'rgba(5,9,18,0.98)');
    ctx.fillStyle = grd;
    ctx.fill();
    if (hover) {
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 26;
    }
    ctx.strokeStyle = hover ? c.color : 'rgba(94,230,255,0.3)';
    ctx.lineWidth = hover ? 2.4 : 1.2;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // 顶部色条
    ctx.fillStyle = c.color;
    ctx.globalAlpha = hover ? 1 : 0.55;
    ctx.fillRect(cx + 24, cy + 6, cw - 48, 3);
    ctx.globalAlpha = 1;
    // 图标
    icon(app, c.icon, cx + cw / 2, cy + 92, 84, c.color);
    // 名称
    ctx.textAlign = 'center';
    ctx.font = font(24);
    ctx.fillStyle = c.color;
    ctx.fillText(c.name, cx + cw / 2, cy + 166);
    // 类型标签
    const tag = c.kind === 'weapon' ? (c.isNew ? '新武器' : c.evolved ? '进 化' : '武器升级') : c.kind === 'passive' ? (c.isNew ? '新被动' : '被动升级') : '恢复';
    ctx.font = font(13, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(tag, cx + cw / 2, cy + 192);
    // 描述
    ctx.font = font(15, '400');
    ctx.fillStyle = 'rgba(231,246,255,0.9)';
    wrapText(ctx, c.desc, cx + cw / 2, cy + 226, cw - 44, 22);
    // 细节
    ctx.font = font(12, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(c.detail || '', cx + cw / 2, cy + ch - 44);
    if (c.evolved && c.evolvedName) {
      ctx.font = font(13);
      ctx.fillStyle = '#ffd166';
      ctx.fillText('→ ' + c.evolvedName, cx + cw / 2, cy + ch - 20);
    }
    // 快捷键角标
    ctx.font = font(18);
    ctx.fillStyle = hover ? c.color : 'rgba(127,147,176,0.65)';
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1), cx + 18, cy + 26);
    ctx.restore();
    cx += cw + gap;
  });
}

function wrapText(ctx, text, cx, y, maxW, lineH) {
  const chars = String(text).split('');
  let line = '';
  let yy = y;
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line.length > 0) {
      ctx.fillText(line, cx, yy);
      line = ch;
      yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, cx, yy);
}

// ───────────────────────── 暂停 ─────────────────────────
export function drawPause(app) {
  const ctx = app.view.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(56);
  ctx.fillStyle = C.cyan;
  ctx.shadowColor = C.cyan;
  ctx.shadowBlur = 26;
  ctx.fillText('暂 停', W / 2, 210);
  ctx.shadowBlur = 0;
  ctx.restore();
  const bx = W / 2 - 150, bw = 300;
  button(app, { id: 'resume', x: bx, y: 290, w: bw, h: 56, label: '继续游戏', color: C.cyan, size: 22 });
  button(app, { id: 'restart', x: bx, y: 360, w: bw, h: 50, label: '重新开始', color: C.gold, size: 20 });
  button(app, { id: 'toMenu', x: bx, y: 424, w: bw, h: 50, label: '返回主菜单', color: C.red, size: 20 });
  // 当前配装
  const p = app.game.player;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(16, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('当前配装', W / 2 - 150, 512);
  let i = 0;
  for (const [id, rt] of p.weapons) {
    const w = WEAPONS[id];
    icon(app, w.icon, W / 2 - 130 + i * 62, 548, 28, w.color);
    ctx.fillStyle = w.color;
    ctx.font = font(12);
    ctx.fillText('Lv' + rt.level, W / 2 - 142 + i * 62, 576);
    i++;
  }
  ctx.restore();
}

// ───────────────────────── 结算 ─────────────────────────
export function drawResult(app) {
  const ctx = app.view.ctx;
  const g = app.game;
  const r = app.result;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.86)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const win = r.victory;
  ctx.font = font(64);
  ctx.fillStyle = win ? C.gold : C.red;
  ctx.shadowColor = win ? C.gold : C.red;
  ctx.shadowBlur = 34;
  ctx.fillText(win ? '虫 潮 肃 清' : '机 体 损 毁', W / 2, 150);
  ctx.shadowBlur = 0;
  ctx.font = font(20, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText(win ? '你击杀了虫后，深空重归寂静' : 'K-07 的信号消失在虫潮之中', W / 2, 204);
  ctx.restore();

  panel(ctx, W / 2 - 300, 250, 600, 220, 0.9);
  const rows = [
    ['存活时间', String(Math.floor(r.time / 60)).padStart(2, '0') + ':' + String(Math.floor(r.time % 60)).padStart(2, '0')],
    ['击杀数量', String(r.kills)],
    ['最终等级', 'Lv.' + r.level],
    ['造成伤害', Math.round(r.damage).toLocaleString()],
    ['获得星币', '+' + r.coins],
  ];
  ctx.save();
  ctx.textBaseline = 'middle';
  rows.forEach((row, i) => {
    const y = 292 + i * 40;
    ctx.textAlign = 'left';
    ctx.font = font(17, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(row[0], W / 2 - 260, y);
    ctx.textAlign = 'right';
    ctx.font = font(24);
    ctx.fillStyle = i === 0 || i === 4 ? C.gold : C.white;
    ctx.fillText(row[1], W / 2 + 260, y);
    ctx.strokeStyle = 'rgba(94,230,255,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 260, y + 19);
    ctx.lineTo(W / 2 + 260, y + 19);
    ctx.stroke();
  });
  ctx.restore();

  button(app, { id: 'again', x: W / 2 - 260, y: 512, w: 240, h: 58, label: '再 来 一 局', color: C.cyan, size: 22 });
  button(app, { id: 'toMenu', x: W / 2 + 20, y: 512, w: 240, h: 58, label: '返 回 主 菜 单', color: C.dim, size: 22 });
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = font(14, '400');
  ctx.fillStyle = 'rgba(127,147,176,0.75)';
  ctx.fillText('提示：按 R 快速重开 · Enter 返回主菜单', W / 2, 620);
  ctx.restore();
}

// ───────────────────────── 机库 ─────────────────────────
export function drawHangar(app) {
  const ctx = app.view.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.9)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(44);
  ctx.fillStyle = C.cyan;
  ctx.shadowColor = C.cyan;
  ctx.shadowBlur = 24;
  ctx.fillText('机 库', W / 2, 64);
  ctx.shadowBlur = 0;
  ctx.font = font(18, '400');
  ctx.fillStyle = C.gold;
  ctx.fillText('星币：' + app.save.coins, W / 2, 106);
  ctx.restore();

  // 机体选择
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(18);
  ctx.fillStyle = C.dim;
  ctx.fillText('选择机体', 60, 160);
  ctx.restore();
  let x = 60;
  const y = 180;
  for (const id of SHIP_ORDER) {
    const ship = SHIPS[id];
    const unlocked = !ship.cost || app.save.unlocks[id] || id === 'recon';
    const sel = app.save.ship === id;
    const hover = app.mouse.x >= x && app.mouse.x <= x + 300 && app.mouse.y >= y && app.mouse.y <= y + 170;
    app.uiButtons.push({ id: 'ship_' + id, x, y, w: 300, h: 170, disabled: false });
    ctx.save();
    cutRect(ctx, x, y, 300, 170, 16);
    ctx.fillStyle = sel ? 'rgba(20,42,68,0.95)' : 'rgba(9,16,30,0.9)';
    ctx.fill();
    ctx.strokeStyle = sel ? C.cyan : hover ? 'rgba(94,230,255,0.7)' : 'rgba(94,230,255,0.22)';
    ctx.lineWidth = sel ? 2.4 : 1.2;
    ctx.stroke();
    if (sel) { ctx.shadowColor = C.cyan; ctx.shadowBlur = 20; ctx.stroke(); ctx.shadowBlur = 0; }
    icon(app, ship.sprite, x + 150, y + 62, 110, null);
    ctx.textAlign = 'center';
    ctx.font = font(19);
    ctx.fillStyle = unlocked ? C.white : C.dim;
    ctx.fillText(ship.name, x + 150, y + 116);
    ctx.font = font(13, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(ship.desc, x + 150, y + 140);
    if (!unlocked) {
      ctx.font = font(14);
      ctx.fillStyle = C.gold;
      ctx.fillText('解锁：' + ship.cost + ' 星币（点击购买）', x + 150, y + 162);
    }
    ctx.restore();
    x += 320;
  }

  // 永久强化
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(18);
  ctx.fillStyle = C.dim;
  ctx.fillText('永久强化（星币购买，永久生效）', 60, 400);
  ctx.restore();
  let my = 424;
  for (const up of META_UPGRADES) {
    const lv = app.save.meta[up.id] || 0;
    const maxed = lv >= up.maxLevel;
    const cost = maxed ? 0 : up.cost(lv);
    const canBuy = !maxed && app.save.coins >= cost;
    ctx.save();
    cutRect(ctx, 60, my, 1160, 62, 12);
    ctx.fillStyle = 'rgba(9,16,30,0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(94,230,255,0.2)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = font(19);
    ctx.fillStyle = C.white;
    ctx.fillText(up.name, 84, my + 25);
    ctx.font = font(14, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(up.desc(lv), 84, my + 46);
    // 等级格子
    for (let i = 0; i < up.maxLevel; i++) {
      const bx2 = 700 + i * 26;
      ctx.fillStyle = i < lv ? C.cyan : 'rgba(94,230,255,0.15)';
      ctx.fillRect(bx2, my + 26, 20, 10);
    }
    ctx.restore();
    if (!maxed) {
      app.uiButtons.push({ id: 'meta_' + up.id, x: 1000, y: my + 12, w: 196, h: 38, disabled: !canBuy });
      ctx.save();
      cutRect(ctx, 1000, my + 12, 196, 38, 10);
      ctx.fillStyle = canBuy ? 'rgba(30,60,96,0.95)' : 'rgba(20,26,38,0.9)';
      ctx.fill();
      ctx.strokeStyle = canBuy ? C.gold : '#2a3446';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = font(15);
      ctx.fillStyle = canBuy ? C.gold : '#41506a';
      ctx.fillText(`升级 · ${cost} 币`, 1098, my + 31);
      ctx.restore();
    } else {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = font(15);
      ctx.fillStyle = C.green;
      ctx.fillText('已满级', 1098, my + 31);
      ctx.restore();
    }
    my += 72;
  }

  button(app, { id: 'back', x: W / 2 - 110, y: H - 70, w: 220, h: 50, label: '返 回', color: C.cyan, size: 20 });
}

// ───────────────────────── 图鉴 ─────────────────────────
export function drawCodex(app) {
  const ctx = app.view.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.93)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(44);
  ctx.fillStyle = C.purple;
  ctx.shadowColor = C.purple;
  ctx.shadowBlur = 24;
  ctx.fillText('图 鉴', W / 2, 56);
  ctx.shadowBlur = 0;
  ctx.restore();

  // 武器
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(17);
  ctx.fillStyle = C.cyan;
  ctx.fillText('武器', 52, 108);
  let y = 120;
  for (const id of WEAPON_ORDER) {
    const w = WEAPONS[id];
    const lv = app.game ? app.game.player.weapons.get(id) : null;
    ctx.restore();
    ctx.save();
    icon(app, w.icon, 72, y + 12, 28, w.color);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = font(16);
    ctx.fillStyle = C.white;
    ctx.fillText(`${w.name}`, 96, y + 4);
    ctx.font = font(12, '400');
    ctx.fillStyle = w.color;
    ctx.fillText(`满级进化：${w.evolvedName}`, 96, y + 22);
    ctx.font = font(12, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(w.desc, 300, y + 4);
    ctx.fillText(`伤害 ${w.levels[0].dmg} → ${w.levels[4].dmg}　冷却 ${w.levels[0].cd}s → ${w.levels[4].cd}s`, 300, y + 22);
    ctx.restore();
    ctx.save();
    y += 58;
  }
  // 被动
  ctx.textAlign = 'left';
  ctx.font = font(17);
  ctx.fillStyle = C.gold;
  ctx.fillText('被动', 640, 108);
  let py = 120;
  for (const id of PASSIVE_ORDER) {
    const d = PASSIVES[id];
    icon(app, d.icon, 660, py + 12, 26, d.color);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = font(15);
    ctx.fillStyle = C.white;
    ctx.fillText(`${d.name}（上限 ${d.maxLevel} 级）`, 684, py + 6);
    ctx.font = font(12, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(d.desc(1), 684, py + 24);
    py += 52;
  }
  ctx.restore();

  // 敌人
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(17);
  ctx.fillStyle = C.red;
  ctx.fillText('虫群', 52, 520);
  let ex = 52;
  const ey = 540;
  for (const key of Object.keys(ENEMIES)) {
    const e = ENEMIES[key];
    if (key === 'elite') continue;
    icon(app, e.sprite, ex + 26, ey + 24, 46, null);
    ctx.textAlign = 'center';
    ctx.font = font(13);
    ctx.fillStyle = C.white;
    ctx.fillText(e.name, ex + 26, ey + 58);
    ctx.font = font(11, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText('HP ' + e.hp + ' · ' + e.dmg + ' 伤害', ex + 26, ey + 74);
    ex += 96;
  }
  icon(app, 'enemy_elite', ex + 30, ey + 24, 56, '#ff9f43');
  ctx.textAlign = 'center';
  ctx.font = font(13);
  ctx.fillStyle = C.gold;
  ctx.fillText('精英守卫', ex + 30, ey + 58);
  ctx.font = font(11, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('精英波出现', ex + 30, ey + 74);
  icon(app, 'boss_queen', ex + 150, ey + 24, 70, '#ff5d6c');
  ctx.fillStyle = C.red;
  ctx.font = font(13);
  ctx.fillText('虫后 · 涅墨西斯', ex + 150, ey + 62);
  ctx.font = font(11, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('15:00 最终 BOSS', ex + 150, ey + 78);
  ctx.restore();

  // 局外强化说明
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = font(13, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('提示：武器最多携带 6 把；每把升到 5 级会进化。死亡后获得的星币可用于机库永久强化。', 52, H - 92);
  ctx.restore();
  button(app, { id: 'back', x: W / 2 - 110, y: H - 62, w: 220, h: 46, label: '返 回', color: C.cyan, size: 20 });
}

// ───────────────────────── 设置 ─────────────────────────
export function drawSettings(app) {
  const ctx = app.view.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.92)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(44);
  ctx.fillStyle = C.green;
  ctx.shadowColor = C.green;
  ctx.shadowBlur = 24;
  ctx.fillText('设 置', W / 2, 90);
  ctx.shadowBlur = 0;
  ctx.restore();

  const s = app.save.settings;
  const rowY = [220, 300, 380];
  const labels = [`音效 ${s.sfxOn ? '开' : '关'}`, `音乐 ${s.musicOn ? '开' : '关'}`, '重置存档'];
  const ids = ['toggleSfx', 'toggleMusic', 'resetSave'];
  rowY.forEach((y, i) => {
    button(app, { id: ids[i], x: W / 2 - 170, y, w: 340, h: 54, label: labels[i], color: i === 2 ? C.red : C.cyan, size: 20 });
  });

  // 音量滑条
  const bars = [
    { id: 'volSfx', label: '音效音量', value: s.sfx, y: 480 },
    { id: 'volMusic', label: '音乐音量', value: s.music, y: 544 },
  ];
  for (const b of bars) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = font(16, '400');
    ctx.fillStyle = C.dim;
    ctx.fillText(b.label, W / 2 - 210, b.y);
    ctx.restore();
    const x0 = W / 2 - 40, x1 = W / 2 + 210;
    ctx.save();
    ctx.fillStyle = 'rgba(94,230,255,0.15)';
    roundRect(ctx, x0, b.y - 5, x1 - x0, 10, 5);
    ctx.fill();
    ctx.fillStyle = C.cyan;
    roundRect(ctx, x0, b.y - 5, (x1 - x0) * b.value, 10, 5);
    ctx.fill();
    ctx.restore();
    app.uiButtons.push({ id: b.id, x: x0, y: b.y - 14, w: x1 - x0, h: 28, slider: true });
  }
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = font(13, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText('点击滑条调节音量 · M 键快速静音', W / 2, H - 130);
  ctx.restore();
  button(app, { id: 'back', x: W / 2 - 110, y: H - 90, w: 220, h: 50, label: '返 回', color: C.cyan, size: 20 });
}

// ───────────────────────── 制作说明 ─────────────────────────
export function drawCredits(app) {
  const ctx = app.view.ctx;
  ctx.save();
  ctx.fillStyle = 'rgba(3,6,14,0.94)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(40);
  ctx.fillStyle = C.cyan;
  ctx.shadowColor = C.cyan;
  ctx.shadowBlur = 22;
  ctx.fillText('制 作 与 素 材', W / 2, 76);
  ctx.shadowBlur = 0;
  const lines = [
    ['《星蚀虫潮 · Eclipse Swarm》', C.white, 20],
    ['一款深空科幻题材的幸存者肉鸽（Survivor-like）', C.dim, 15],
    ['', C.dim, 12],
    ['程序 / 设计 / 排版：DeepSeek Harness AI Agent', C.white, 16],
    ['引擎：原生 JavaScript + Canvas 2D（零依赖、离线可玩）', C.dim, 15],
    ['', C.dim, 12],
    ['美术素材：Kenney（kenney.nl）— Creative Commons CC0 1.0', C.gold, 16],
    ['Space Shooter Remastered / Particle Pack / UI Pack', C.dim, 14],
    ['音效素材：Kenney — Sci-Fi Sounds / Interface Sounds（CC0 1.0）', C.gold, 13],
    ['BGM：WebAudio 程序化实时合成（原创，无版权素材）', C.dim, 14],
    ['', C.dim, 12],
    ['感谢 Kenney 持续向独立游戏社区免费提供高质量 CC0 素材', C.dim, 13],
  ];
  let y = 170;
  for (const [txt, color, size] of lines) {
    ctx.font = font(size, '400');
    ctx.fillStyle = color;
    ctx.fillText(txt, W / 2, y);
    y += size + 14;
  }
  ctx.restore();
  button(app, { id: 'back', x: W / 2 - 110, y: H - 84, w: 220, h: 50, label: '返 回', color: C.cyan, size: 20 });
}

// ───────────────────────── 加载页 ─────────────────────────
export function drawLoading(app) {
  const ctx = app.view.ctx;
  ctx.save();
  ctx.fillStyle = '#04050c';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(34);
  ctx.fillStyle = C.cyan;
  ctx.shadowColor = C.cyan;
  ctx.shadowBlur = 20;
  ctx.fillText('星蚀虫潮', W / 2, H / 2 - 60);
  ctx.shadowBlur = 0;
  const prog = app.loadProgress || 0;
  const bw = 420;
  ctx.fillStyle = 'rgba(94,230,255,0.15)';
  roundRect(ctx, W / 2 - bw / 2, H / 2 + 10, bw, 8, 4);
  ctx.fill();
  ctx.fillStyle = C.cyan;
  roundRect(ctx, W / 2 - bw / 2, H / 2 + 10, bw * prog, 8, 4);
  ctx.fill();
  ctx.font = font(14, '400');
  ctx.fillStyle = C.dim;
  ctx.fillText(prog < 1 ? '正在装载素材… ' + Math.round(prog * 100) + '%' : '点击开始 / 按任意键进入', W / 2, H / 2 + 50);
  ctx.restore();
}