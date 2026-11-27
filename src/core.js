// 星蚀虫潮 · 核心工具层：数学 / 随机 / 输入 / 视口 / 相机 / 空间哈希 / 资源加载
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const chance = (p) => Math.random() < p;
export const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
};
export const dist = (ax, ay, bx, by) => Math.sqrt(dist2(ax, ay, bx, by));
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
export const approach = (v, target, step) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
export const fmtTime = (s) => {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${sec < 10 ? '0' : ''}${sec}`;
};

// 可复现随机数（mulberry32），用于自动对局测试
export class RNG {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + this.next() * (b - a); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
}

export function shuffle(arr, rng = null) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng ? Math.floor(rng.next() * (i + 1)) : ((Math.random() * (i + 1)) | 0);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ───────────────────────── 输入 ─────────────────────────
export class Input {
  constructor(target = window) {
    this.down = new Set();
    this.justDown = new Set();
    this.mouse = { x: 0, y: 0, down: false, clicked: false };
    this.wheel = 0;
    this.anyKeyAt = 0;
    const prevent = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);
    target.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.down.add(e.code);
      this.justDown.add(e.code);
      this.anyKeyAt = performance.now();
      if (prevent.has(e.code)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    window.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    window.addEventListener('mouseup', () => (this.mouse.down = false));
    window.addEventListener('wheel', (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true });
  }
  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  pressed(code) { return this.justDown.has(code); }
  get left() { return this.isDown('KeyA', 'ArrowLeft'); }
  get right() { return this.isDown('KeyD', 'ArrowRight'); }
  get up() { return this.isDown('KeyW', 'ArrowUp'); }
  get downKey() { return this.isDown('KeyS', 'ArrowDown'); }
  endFrame() { this.justDown.clear(); this.mouse.clicked = false; this.wheel = 0; }
  // 把浏览器坐标换算成逻辑坐标（letterbox 适配）
  toLogical(clientX, clientY, view) {
    const rect = view.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.offX) / view.scale,
      y: (clientY - rect.top - view.offY) / view.scale,
    };
  }
}

// ───────────────────────── 视口（1280x720 逻辑分辨率 + 黑边自适应） ─────────────────────────
export const LOGIC_W = 1280;
export const LOGIC_H = 720;

export class Viewport {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.scale = 1;
    this.offX = 0;
    this.offY = 0;
    this.dpr = 1;
    this.resize();
  }
  resize() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.scale = Math.min(w / LOGIC_W, h / LOGIC_H);
    this.offX = Math.round((w - LOGIC_W * this.scale) / 2);
    this.offY = Math.round((h - LOGIC_H * this.scale) / 2);
  }
  begin() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04050a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(
      this.dpr * this.scale, 0, 0, this.dpr * this.scale,
      this.dpr * this.offX, this.dpr * this.offY
    );
    return ctx;
  }
  mouseLogical(input) {
    const m = input.mouse;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (m.x - rect.left - this.offX) / this.scale,
      y: (m.y - rect.top - this.offY) / this.scale,
    };
  }
}

// ───────────────────────── 相机（跟随 + 震屏 + 缩放） ─────────────────────────
export class Camera {
  constructor() {
    this.x = 0; this.y = 0; this.zoom = 1;
    this.shake = 0; this.shakeX = 0; this.shakeY = 0;
    this.leadX = 0; this.leadY = 0;
  }
  kick(amount) { this.shake = Math.min(26, this.shake + amount); }
  update(dt, tx, ty) {
    // 平滑跟随
    const k = 1 - Math.pow(0.001, dt);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    // 震屏衰减
    this.shake *= Math.pow(0.86, dt * 60);
    if (this.shake < 0.05) this.shake = 0;
    const s = this.shake;
    this.shakeX = (Math.random() * 2 - 1) * s;
    this.shakeY = (Math.random() * 2 - 1) * s;
  }
  get renderX() { return this.x + this.shakeX; }
  get renderY() { return this.y + this.shakeY; }
  // 屏幕坐标 → 世界坐标
  toWorld(sx, sy) {
    return {
      x: (sx - LOGIC_W / 2) / this.zoom + this.renderX,
      y: (sy - LOGIC_H / 2) / this.zoom + this.renderY,
    };
  }
}

// ───────────────────────── 空间哈希（网格加速碰撞查询） ─────────────────────────
export class SpatialHash {
  constructor(cell = 90) {
    this.cell = cell;
    this.buckets = new Map();
    this.stamp = 0;
  }
  clear() { this.buckets.clear(); this.stamp++; }
  _key(cx, cy) { return (cx + 512) * 4096 + (cy + 512); }
  insert(e, r = 0) {
    const c = this.cell;
    const x0 = Math.floor((e.x - r) / c), x1 = Math.floor((e.x + r) / c);
    const y0 = Math.floor((e.y - r) / c), y1 = Math.floor((e.y + r) / c);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = this._key(cx, cy);
        let b = this.buckets.get(k);
        if (!b) { b = []; this.buckets.set(k, b); }
        b.push(e);
      }
    }
  }
  // 查询圆形范围内的实体，结果写入 out（会被清空）
  query(x, y, r, out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const b = this.buckets.get(this._key(cx, cy));
        if (!b) continue;
        for (let i = 0; i < b.length; i++) {
          const e = b[i];
          if (e.dead) continue;
          const dx = e.x - x, dy = e.y - y;
          if (dx * dx + dy * dy <= r2 + (e.r || 0) * (e.r || 0)) out.push(e);
        }
      }
    }
    return out;
  }
}

// ───────────────────────── 资源加载 ─────────────────────────
export class Assets {
  constructor() {
    this.images = new Map();
    this.fonts = new Set();
    this.failed = [];
  }
  async loadImages(map, onProgress, rng = null) {
    const keys = Object.keys(map);
    let done = 0;
    const jobs = keys.map(
      (key) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            this.images.set(key, img);
            done++;
            onProgress && onProgress(done, keys.length);
            resolve();
          };
          img.onerror = () => {
            this.images.set(key, null);
            this.failed.push(key);
            done++;
            onProgress && onProgress(done, keys.length);
            resolve();
          };
          img.src = map[key];
        })
    );
    await Promise.all(jobs);
    return this;
  }
  async loadFonts(list) {
    if (!window.FontFace || !document.fonts) return;
    for (const f of list) {
      try {
        const face = new FontFace(f.family, `url(${f.url})`);
        await face.load();
        document.fonts.add(face);
        this.fonts.add(f.family);
      } catch (e) {
        this.failed.push('font:' + f.family);
      }
    }
    try { await document.fonts.ready; } catch (e) { /* 忽略 */ }
  }
  img(key) { return this.images.get(key) || null; }
}

// 通用：文件 → dataURL 不用，直接相对路径即可

// ───────────────────────── 绘图小工具 ─────────────────────────
export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
// 切角矩形（科幻面板）
export function cutRect(ctx, x, y, w, h, c) {
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}
export function glowText(ctx, text, x, y, size, color, align = 'left', glow = 14, weight = '700', family = null) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family || '"Kenney Future", "Microsoft YaHei", "PingFang SC", sans-serif'}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = glow * 2;
  ctx.globalAlpha = 0.6;
  ctx.fillText(text, x, y);
  ctx.restore();
}