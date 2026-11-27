// 星蚀虫潮 · 渲染层：星空背景 / 视差星云 / 精灵绘制 / 辉光粒子 / 闪电 / 数字 / 屏幕特效
import { LOGIC_W, LOGIC_H, TAU, clamp, rand, dist } from './core.js';
import { C, WEAPONS } from './data.js';

// 预渲染着色精灵缓存（白图 → 指定颜色）
class TintCache {
  constructor() { this.cache = new Map(); }
  get(assets, key, color) {
    const id = key + '|' + color;
    let cv = this.cache.get(id);
    if (cv) return cv;
    const img = assets.img(key);
    if (!img) return null;
    cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const c = cv.getContext('2d');
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, cv.width, cv.height);
    this.cache.set(id, cv);
    return cv;
  }
}

// 预缩放精灵缓存：把原图按目标显示尺寸做一次高质量缩放（+可选纯色着色），
// 后续每帧只做 1:1 贴图，避免「每帧从大图缩到小图」带来的发虚。
class SpriteCache {
  constructor() { this.cache = new Map(); }
  get(assets, key, w, h, color = null) {
    const W = Math.max(1, Math.round(w));
    const H = Math.max(1, Math.round(h));
    const id = key + '|' + W + 'x' + H + '|' + (color || '');
    let cv = this.cache.get(id);
    if (cv) return cv;
    const img = assets.img(key);
    if (!img) return null;
    cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 0, 0, W, H);
    if (color) {
      // 纯色剪影（用于受击闪白）：保留原图 alpha，只把颜色替换掉
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = color;
      c.fillRect(0, 0, W, H);
    }
    this.cache.set(id, cv);
    return cv;
  }
}

export class Renderer {
  constructor(assets, view) {
    this.assets = assets;
    this.view = view;
    this.tint = new TintCache();
    this.sprite = new SpriteCache();
    this.stars = [];
    this.meteors = [];
    this.initBackdrop();
    this.vignette = this.makeVignette();
    this.scanline = this.makeScanlines();
    this.time = 0;
  }

  // 世界坐标 → 设备像素对齐（消除移动时的亚像素抖动/发虚）
  get pxStep() {
    const k = this.view.scale * this.view.dpr;
    return k > 0 ? 1 / k : 1;
  }
  snap(v) {
    const s = this.pxStep;
    return Math.round(v / s) * s;
  }

  initBackdrop() {
    // 三层星空（视差）
    const layers = [
      { n: 150, p: 0.12, sizeMin: 1, sizeMax: 1.8, alpha: 0.55, color: '#7f9fd0' },
      { n: 90, p: 0.28, sizeMin: 1.2, sizeMax: 2.6, alpha: 0.7, color: '#bcd6ff' },
      { n: 45, p: 0.5, sizeMin: 2, sizeMax: 4, alpha: 0.9, color: '#eaf6ff' },
    ];
    for (const L of layers) {
      for (let i = 0; i < L.n; i++) {
        this.stars.push({
          x: rand(0, LOGIC_W * 2), y: rand(0, LOGIC_H * 2),
          s: rand(L.sizeMin, L.sizeMax), p: L.p, a: L.alpha, c: L.color,
          tw: rand(0, TAU),
        });
      }
    }
    for (let i = 0; i < 7; i++) {
      this.meteors.push({
        x: rand(-1200, 1200), y: rand(-900, 900),
        s: rand(30, 90), rot: rand(0, TAU), vr: rand(-0.15, 0.15),
        p: rand(0.45, 0.65), key: ['meteor_big', 'meteor_med', 'meteor_small'][i % 3],
      });
    }
  }

  makeVignette() {
    const cv = document.createElement('canvas');
    cv.width = LOGIC_W; cv.height = LOGIC_H;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(LOGIC_W / 2, LOGIC_H / 2, LOGIC_H * 0.34, LOGIC_W / 2, LOGIC_H / 2, LOGIC_H * 0.86);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.62)');
    c.fillStyle = g;
    c.fillRect(0, 0, LOGIC_W, LOGIC_H);
    return cv;
  }

  makeScanlines() {
    const cv = document.createElement('canvas');
    cv.width = LOGIC_W; cv.height = LOGIC_H;
    const c = cv.getContext('2d');
    c.fillStyle = 'rgba(120,190,255,0.028)';
    for (let y = 0; y < LOGIC_H; y += 4) c.fillRect(0, y, LOGIC_W, 1);
    return cv;
  }

  drawImage(key, x, y, w, h, rot = 0, alpha = 1) {
    const spr = this.sprite.get(this.assets, key, w, h);
    if (!spr) return false;
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.snap(x), this.snap(y));
    if (rot) ctx.rotate(rot);
    ctx.drawImage(spr, -spr.width / 2, -spr.height / 2);
    ctx.restore();
    return true;
  }

  drawTinted(key, color, x, y, w, h, rot = 0, alpha = 1) {
    const spr = this.sprite.get(this.assets, key, w, h, color);
    if (!spr) return;
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.snap(x), this.snap(y));
    if (rot) ctx.rotate(rot);
    ctx.drawImage(spr, -spr.width / 2, -spr.height / 2);
    ctx.restore();
  }

  // 给精灵描一圈暗色轮廓 + 细亮边：在明亮的星云背景上把轮廓"抠"出来，视觉上立刻变清晰
  drawSpriteOutline(key, color, x, y, w, h, rot = 0, alpha = 0.55, thick = 1.6) {
    const spr = this.sprite.get(this.assets, key, w, h, color);
    if (!spr) return;
    const ctx = this.view.ctx;
    const t = Math.max(1, thick);
    const offsets = [
      [-t, 0], [t, 0], [0, -t], [0, t],
      [-t, -t], [t, -t], [-t, t], [t, t],
    ];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.snap(x), this.snap(y));
    if (rot) ctx.rotate(rot);
    const hw = spr.width / 2, hh = spr.height / 2;
    for (let i = 0; i < offsets.length; i++) {
      ctx.drawImage(spr, -hw + offsets[i][0], -hh + offsets[i][1]);
    }
    ctx.restore();
  }

  // 菜单背景：缓慢漂移的星空
  drawMenuBackdrop(dt) {
    this.time += dt;
    this.drawBackdrop(this.view.ctx, { renderX: this.time * 26, renderY: this.time * 12 });
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.drawImage(this.vignette, 0, 0);
    ctx.drawImage(this.scanline, 0, 0);
    ctx.restore();
  }

  // ───────── 主绘制 ─────────
  draw(game, camera, dt) {
    this.time += dt;
    const ctx = this.view.ctx;
    // 主画布用默认（双线性）采样即可：精灵已经预缩放到目标尺寸，只有旋转需要重采样；
// 若这里开 'high'，会让每帧所有贴图都走高成本滤波，直接拖垮帧率。
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    const cam = camera;
    // 背景（屏幕空间视差）
    this.drawBackdrop(ctx, cam);
    // 世界坐标（相机平移对齐到设备像素，消除移动时的亚像素抖动/发虚）
    ctx.save();
    ctx.translate(LOGIC_W / 2, LOGIC_H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-this.snap(cam.renderX), -this.snap(cam.renderY));
    const view = { x0: cam.renderX - LOGIC_W / 2 - 120, x1: cam.renderX + LOGIC_W / 2 + 120, y0: cam.renderY - LOGIC_H / 2 - 120, y1: cam.renderY + LOGIC_H / 2 + 120 };
    this.drawPickups(game, view);
    this.drawMines(game, view);
    this.drawEnemies(game, view);
    this.drawPlayer(game);
    this.drawBullets(game, view);
    this.drawArcs(game);
    this.drawParticles(game, view);
    this.drawNumbers(game, view);
    this.drawExplosionFrames(game, view);
    ctx.restore();
    // 屏幕空间特效
    this.drawOverlays(game);
  }

  drawBackdrop(ctx, cam) {
    // 底色
    ctx.fillStyle = '#04050c';
    ctx.fillRect(0, 0, LOGIC_W, LOGIC_H);
    // 两层星云贴图（视差 + 叠加）
    const img = this.assets.img('bg_tile');
    if (img) {
      const layers = [
        { p: 0.16, scale: 1.5, alpha: 0.34 },
        { p: 0.3, scale: 2.4, alpha: 0.16 },
      ];
      for (const L of layers) {
        const tw = img.width * L.scale, th = img.height * L.scale;
        if (tw <= 0) continue;
        const ox = -((cam.renderX * L.p) % tw) - tw;
        const oy = -((cam.renderY * L.p) % th) - th;
        ctx.save();
        ctx.globalAlpha = L.alpha;
        ctx.globalCompositeOperation = 'lighter';
        for (let x = ox; x < LOGIC_W + tw; x += tw) {
          for (let y = oy; y < LOGIC_H + th; y += th) {
            ctx.drawImage(img, x, y, tw, th);
          }
        }
        ctx.restore();
      }
    }
    // 星点（位置取整，避免亚像素闪烁）
    for (const s of this.stars) {
      const x = Math.round(((s.x - cam.renderX * s.p) % (LOGIC_W * 2) + LOGIC_W * 2) % (LOGIC_W * 2));
      const y = Math.round(((s.y - cam.renderY * s.p) % (LOGIC_H * 2) + LOGIC_H * 2) % (LOGIC_H * 2));
      if (x > LOGIC_W + 4 || y > LOGIC_H + 4) continue;
      const tw = 0.65 + 0.35 * Math.sin(this.time * 1.6 + s.tw);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = s.c;
      const ss = s.s < 1.5 ? 1 : Math.round(s.s);
      ctx.fillRect(x, y, ss, ss);
    }
    ctx.globalAlpha = 1;
    // 漂浮陨石（装饰，半透明）
    for (const m of this.meteors) {
      const x = ((m.x - cam.renderX * m.p) % (LOGIC_W * 2.4) + LOGIC_W * 2.4) % (LOGIC_W * 2.4) - 200;
      const y = ((m.y - cam.renderY * m.p) % (LOGIC_H * 2.4) + LOGIC_H * 2.4) % (LOGIC_H * 2.4) - 200;
      m.rot += m.vr * 0.004;
      if (x > LOGIC_W + 120 || y > LOGIC_H + 120) continue;
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.translate(x, y);
      ctx.rotate(m.rot);
      const img2 = this.assets.img(m.key);
      if (img2) ctx.drawImage(img2, -m.s / 2, -m.s / 2, m.s, m.s);
      ctx.restore();
    }
  }

  drawPlayer(game) {
    const p = game.player;
    if (p.hp <= 0) return;
    const ctx = this.view.ctx;
    const rot = p.angle + Math.PI / 2;
    // 源图 99x75（比例 1.32），按比例放大显示，避免被压扁/拉伸导致发虚
    const PW = 64, PH = 48;

    // ① 速度感交给推进器粒子，不再给机体叠残影（残影会让人误以为画面发虚）

    // ② 推进火光（两个叠加层次：外圈冷光 + 内圈亮芯）
    if (p.thruster > 0.12) {
      const back = p.angle + Math.PI;
      const fx = p.x + Math.cos(back) * 30, fy = p.y + Math.sin(back) * 30;
      const flick = 0.82 + Math.sin(this.time * 42) * 0.18;
      const thr = p.thruster;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const outer = this.sprite.get(this.assets, 'p_flare', 44, 40, '#3fb6ff');
      if (outer) {
        ctx.globalAlpha = 0.5 * thr;
        ctx.translate(this.snap(fx), this.snap(fy));
        ctx.rotate(back);
        ctx.drawImage(outer, -outer.width / 2, -outer.height / 2 * flick, outer.width, outer.height * flick);
      }
      ctx.restore();
      const core = this.sprite.get(this.assets, 'p_glow', 26, 26, '#bff6ff');
      if (core) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.75 * thr;
        ctx.drawImage(core, this.snap(fx - 13) + 0, this.snap(fy - 13), 26, 26);
        ctx.restore();
      }
    }

    // ③ 机体本体：暗色描边压住背景噪点 → 轮廓清晰；再叠一层极淡的亮边
    const blink = p.iframe > 0 && Math.floor(this.time * 16) % 2 === 0;
    this.drawSpriteOutline(p.ship.sprite, '#050912', p.x, p.y, PW, PH, rot, 0.85, 2.0);
    this.drawSpriteOutline(p.ship.sprite, '#5ee6ff', p.x, p.y, PW, PH, rot, 0.22, 1.0);
    this.drawImage(p.ship.sprite, p.x, p.y, PW, PH, rot, blink ? 0.62 : 1);
    if (p.hurtFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      this.drawTinted(p.ship.sprite, '#ffffff', p.x, p.y, PW, PH, rot, clamp(p.hurtFlash, 0, 1) * 0.7);
      ctx.restore();
    }

    // ④ 护盾
    if (p.iframe > 0) {
      const shield = this.sprite.get(this.assets, 'fx_shield', 104, 104, '#5ee6ff');
      if (shield) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.26 + 0.14 * Math.sin(this.time * 20);
        ctx.translate(this.snap(p.x), this.snap(p.y));
        ctx.rotate(this.time * 1.2);
        ctx.drawImage(shield, -shield.width / 2, -shield.height / 2);
        ctx.restore();
      }
    }
    // ⑤ 脚下的定位环
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(this.snap(p.x), this.snap(p.y + 18), 32, 10, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  drawEnemies(game, view) {
    const ctx = this.view.ctx;
    for (const e of game.enemies) {
      if (e.dead) continue;
      if (e.x < view.x0 || e.x > view.x1 || e.y < view.y0 || e.y > view.y1) continue;
      const isBig = e.isBoss || e.isElite;
      // 自爆虫引信闪烁
      if (e.type === 'bomber' && e.fuse > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.25 + 0.35 * Math.sin(this.time * 40);
        const g = this.tint.get(this.assets, 'p_glow', '#ff5d6c');
        if (g) ctx.drawImage(g, e.x - 42, e.y - 42, 84, 84);
        ctx.restore();
      }
      // 精英/Boss 光环
      if (isBig) {
        const auraColor = e.isBoss ? '#ff5d6c' : '#ff9f43';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.16 + 0.06 * Math.sin(this.time * 4);
        const g = this.tint.get(this.assets, 'p_glow', auraColor);
        const rr = e.size * 0.95;
        if (g) ctx.drawImage(g, e.x - rr, e.y - rr, rr * 2, rr * 2);
        ctx.restore();
      }
      // 本体
      const ew = e.size;
      const eh = e.size * (e.def && e.def.behavior === 'boss' ? 1 : 0.9);
      // 大怪先描一圈暗边，从虫群里"抠"出轮廓
      if (isBig) this.drawSpriteOutline(e.sprite, '#050912', e.x, e.y, ew, eh, e.angle, 0.8, 2.4);
      this.drawImage(e.sprite, e.x, e.y, ew, eh, e.angle, 1);
      // 受击反馈：白色「剪影」闪 + 命中点扩散环（不再是糊在身上的白色圆斑）
      if (e.flash > 0) {
        const crit = (e.critT || 0) > 0;
        const fa = clamp(e.flash * 5.5, 0, 0.9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this.drawTinted(e.sprite, crit ? '#ffd166' : '#ffffff', e.x, e.y, ew, eh, e.angle, fa);
        ctx.restore();
        if (isBig) {
          // 大怪额外叠一层彩色轮廓光，让"打中了"更明显
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          this.drawTinted(e.sprite, crit ? '#ffd166' : '#9fe8ff', e.x, e.y, ew * 1.04, eh * 1.04, e.angle, fa * 0.5);
          ctx.restore();
        }
      }
      // 血条（大怪）
      if (isBig && !e.isBoss) {
        const w = e.size * 1.1, h = 5;
        const hpR = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(e.x - w / 2, e.y - e.size * 0.62, w, h);
        ctx.fillStyle = hpR > 0.5 ? '#ffd166' : '#ff5d6c';
        ctx.fillRect(e.x - w / 2, e.y - e.size * 0.62, w * hpR, h);
      }
      if (e.isBoss) {
        const w = 320, h = 8;
        const hpR = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(e.x - w / 2, e.y - e.size * 0.75, w, h);
        ctx.fillStyle = '#ff5d6c';
        ctx.fillRect(e.x - w / 2, e.y - e.size * 0.75, w * hpR, h);
        ctx.strokeStyle = 'rgba(255,93,108,0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(e.x - w / 2, e.y - e.size * 0.75, w, h);
      }
    }
  }

  drawBullets(game, view) {
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of game.bullets) {
      if (b.dead) continue;
      if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
      const img = this.assets.img(b.sprite);
      if (img) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.drawImage(img, -b.size / 2, -b.size * 0.28, b.size, b.size * 0.55);
        ctx.restore();
      }
      // 弹芯光点
      const g = this.tint.get(this.assets, 'p_glow', '#bff6ff');
      if (g) {
        const s = b.r * 3.2;
        ctx.globalAlpha = 0.5;
        ctx.drawImage(g, b.x - s / 2, b.y - s / 2, s, s);
        ctx.globalAlpha = 1;
      }
    }
    // 敌方弹幕
    for (const b of game.ebullets) {
      if (b.dead) continue;
      if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
      const g = this.tint.get(this.assets, 'p_glow', '#ff5d6c');
      if (g) {
        const s = 34;
        ctx.globalAlpha = 0.9;
        ctx.drawImage(g, b.x - s / 2, b.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd9dd';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawArcs(game) {
    for (const arc of game.arcs) {
      const a = clamp(arc.life / arc.maxLife, 0, 1);
      const pts = arc.points;
      this.lightning(pts, arc.color, a);
    }
  }

  lightning(points, color, alpha) {
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 生成抖动路径
    const path = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const steps = 5;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const jitter = 14 * (0.3 + Math.random() * 0.7);
        path.push({
          x: a.x + (b.x - a.x) * t + rand(-jitter, jitter),
          y: a.y + (b.y - a.y) * t + rand(-jitter, jitter),
        });
      }
    }
    path.push(points[points.length - 1]);
    const stroke = (w, col, al) => {
      ctx.globalAlpha = al * alpha;
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
      ctx.stroke();
    };
    stroke(14, color, 0.18);
    stroke(7, color, 0.5);
    stroke(2.4, '#ffffff', 0.95);
    ctx.restore();
  }

  drawParticles(game, view) {
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of game.particles) {
      if (p.life <= 0) continue;
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      const t = p.life / p.maxLife;
      const al = p.alpha * (p.add ? t : Math.min(1, t * 2));
      if (al <= 0.01) continue;
      const img = p.color ? this.tint.get(this.assets, p.sprite, p.color) : this.assets.img(p.sprite);
      if (!img) continue;
      ctx.globalAlpha = al;
      if (p.rot) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(img, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      } else {
        ctx.drawImage(img, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.restore();
  }

  drawExplosionFrames(game, view) {
    const ctx = this.view.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of game.fx) {
      const t = f.t / f.life;
      if (t < 0 || t > 1) continue;
      if (f.x < view.x0 - 200 || f.x > view.x1 + 200) continue;
      const frame = Math.min(19, Math.floor(t * 20));
      const key = 'fire_' + String(frame).padStart(2, '0');
      const img = this.assets.img(key);
      if (!img) continue;
      const size = 90 * f.scale * (0.75 + t * 0.6);
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.drawImage(img, f.x - size / 2, f.y - size / 2, size, size);
    }
    ctx.restore();
  }

  drawPickups(game, view) {
    const ctx = this.view.ctx;
    const p = game.player;
    for (const it of game.pickups) {
      if (it.dead) continue;
      if (it.x < view.x0 || it.x > view.x1 || it.y < view.y0 || it.y > view.y1) continue;
      const bob = Math.sin(this.time * 3 + it.id) * 2;
      if (it.type === 'coin') {
        this.drawImage('pickup_coin', it.x, it.y + bob, 22, 22, this.time * 2, 1);
        continue;
      }
      if (it.type === 'heart' || it.type === 'magnet' || it.type === 'bomb') {
        const color = it.type === 'heart' ? '#ff5d6c' : it.type === 'magnet' ? '#5ee6ff' : '#ffd166';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.4 + 0.15 * Math.sin(this.time * 5 + it.id);
        const g = this.tint.get(this.assets, 'p_glow', color);
        if (g) ctx.drawImage(g, it.x - 26, it.y - 26 + bob, 52, 52);
        ctx.restore();
        this.drawImage(it.type === 'heart' ? 'pickup_heart' : it.type === 'magnet' ? 'pickup_magnet' : 'pickup_bomb', it.x, it.y + bob, 30, 30, 0, 1);
        continue;
      }
      // 经验晶体：程序化绘制的发光菱形
      const size = it.type === 'xp3' ? 15 : it.type === 'xp2' ? 11 : 8;
      const color = it.type === 'xp3' ? '#ffd166' : it.type === 'xp2' ? '#5ee6ff' : '#7dffb0';
      ctx.save();
      ctx.translate(it.x, it.y + bob);
      ctx.rotate(this.time * 2 + it.id);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.7, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawMines(game, view) {
    const ctx = this.view.ctx;
    for (const m of game.mines) {
      if (m.dead) continue;
      if (m.x < view.x0 || m.x > view.x1 || m.y < view.y0 || m.y > view.y1) continue;
      const t = clamp(m.t / m.fuse, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // 危险范围
      ctx.globalAlpha = 0.06 + t * 0.08;
      ctx.fillStyle = '#ffb85e';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, TAU);
      ctx.fill();
      // 核心
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(this.time * 14);
      const g = this.tint.get(this.assets, 'p_ring', '#ffb85e');
      if (g) {
        const s = 40 + t * 26;
        ctx.drawImage(g, m.x - s / 2, m.y - s / 2, s, s);
      }
      ctx.restore();
    }
  }

  drawNumbers(game, view) {
    const ctx = this.view.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const n of game.numbers) {
      if (n.life <= 0) continue;
      if (n.x < view.x0 || n.x > view.x1 || n.y < view.y0 || n.y > view.y1) continue;
      const t = clamp(n.life / (n.crit ? 0.9 : 0.65), 0, 1);
      ctx.globalAlpha = Math.min(1, t * 1.6);
      const size = n.crit ? 26 : 17;
      ctx.font = `700 ${size}px "Kenney Future", "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = n.color;
      ctx.shadowColor = n.color;
      ctx.shadowBlur = n.crit ? 16 : 6;
      ctx.fillText(n.text, n.x, n.y);
    }
    ctx.restore();
  }

  drawOverlays(game) {
    const ctx = this.view.ctx;
    // 受击红闪
    if (game.player.hurtFlash > 0) {
      const a = game.player.hurtFlash * 0.34;
      const g = ctx.createRadialGradient(LOGIC_W / 2, LOGIC_H / 2, LOGIC_H * 0.3, LOGIC_W / 2, LOGIC_H / 2, LOGIC_H * 0.78);
      g.addColorStop(0, `rgba(255,40,60,0)`);
      g.addColorStop(1, `rgba(255,40,60,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, LOGIC_W, LOGIC_H);
    }
    // 全屏闪白
    if (game.flash > 0) {
      ctx.globalAlpha = clamp(game.flash, 0, 1) * 0.5;
      ctx.fillStyle = '#dff6ff';
      ctx.fillRect(0, 0, LOGIC_W, LOGIC_H);
      ctx.globalAlpha = 1;
    }
    // 暗角 + 扫描线
    ctx.drawImage(this.vignette, 0, 0);
    ctx.drawImage(this.scanline, 0, 0);
  }
}