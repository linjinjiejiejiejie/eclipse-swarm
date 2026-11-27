// 《星蚀虫潮》音频系统 —— 纯原生 ES Module，零依赖。
// 构造零副作用：AudioContext / HTMLAudioElement 全部推迟到 init()（用户手势内调用）。
// 高频音效做同名 25ms 限流 + 多实例轮转；BGM 用 25ms 调度器 + 100ms lookahead
// 提前排 16 分音符；所有层音量走 setTargetAtTime，音源 stop 后立即 disconnect 防泄漏。

const SFX_NAMES = ['shoot', 'shoot_big', 'impact', 'explosion', 'explosion_big', 'arc', 'shield', 'engine', 'bomb',
  'pickup_xp', 'pickup_xp2', 'pickup_item', 'levelup', 'click', 'hover', 'hurt', 'boss_warn', 'coin', 'shield_down',
  'zap', 'two_tone'];

// 分类音量表：爆炸 0.9 / 射击 0.35 / 命中 0.3 / 拾取 0.5 / UI 0.5 / 受伤 0.8
const SFX_VOLUME = {
  explosion: 0.9, explosion_big: 0.9, bomb: 0.9, shoot: 0.35, shoot_big: 0.35, arc: 0.35, zap: 0.35,
  impact: 0.3, engine: 0.3, shield: 0.35, shield_down: 0.4,
  pickup_xp: 0.5, pickup_xp2: 0.5, pickup_item: 0.5, coin: 0.5,
  levelup: 0.5, click: 0.5, hover: 0.5, boss_warn: 0.6, two_tone: 0.5, hurt: 0.8,
};
const HOT_SFX = new Set(['shoot', 'shoot_big', 'impact', 'explosion', 'pickup_xp', 'pickup_xp2']);
const THROTTLED = new Set(['shoot', 'impact', 'pickup_xp']); // 高频音效 25ms 限流

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---- 程序化 BGM 素材（A 小调，8 小节循环 = Am-F-C-G 弹两遍） ----
const BPM_BASE = 92, BPM_TOP = 128;
const CHORD_ROOTS = [45, 41, 36, 43]; // Am(A2) / F(F2) / C(C2) / G(G2)
const CHORD_TONES = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]];
const BASS_PATTERN = [0, -1, 0, -1, 7, -1, 0, -1, 0, -1, 7, -1, 12, -1, 7, -1];
const ARP_INDEX = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2];
const LEAD_PATTERN = [0, -1, 3, -1, 7, -1, 5, -1, 3, -1, 0, -1, 10, -1, 7, -1];

export class AudioSystem {
  constructor() {
    // 只初始化字段：不创建 AudioContext、不 new Audio()、不访问 DOM
    this._ctx = null; this._masterGain = null; this._musicGain = null; this._layers = null; this._noiseBuf = null;
    this._initPromise = null; this._sfxVolume = 0.7; this._musicVolume = 0.5;
    this._sfxEnabled = true; this._musicEnabled = true; this._intensity = 0.15;
    this._musicWanted = false; this._musicPlaying = false;
    this._pools = Object.create(null); this._rot = Object.create(null); this._last = Object.create(null);
    this._timer = null; this._step = 0; this._nextTime = 0;
  }

  get ready() { const c = this._ctx; return !!(c && c.state === 'running'); }

  // 用户手势里调用；可重复调用；返回 Promise；绝不抛异常
  init() {
    try {
      if (this._ctx) {
        // 已建过 context：再次手势只需尝试 resume，并补上音乐
        if (this._ctx.state === 'suspended') { const p = this._ctx.resume(); if (p && p.catch) p.catch(() => {}); }
        this._maybeStartMusic();
        return Promise.resolve();
      }
      if (!this._initPromise) this._initPromise = this._boot();
      return this._initPromise;
    } catch (e) { return Promise.resolve(); }
  }

  async _boot() {
    // 先预热音效（即使 WebAudio 不可用也无妨，play 会被 ready 拦住）
    try { this._preload(); } catch (e) { /* 无 Audio 构造器的环境静默降级 */ }
    try {
      const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return; // 无 WebAudio 环境（如 Node）：完全静默
      const ctx = new AC();
      this._ctx = ctx;
      // 主链路：BGM 层 → musicGain → masterGain(0.8) → destination
      this._masterGain = ctx.createGain(); this._masterGain.gain.value = 0.8;
      this._masterGain.connect(ctx.destination);
      this._musicGain = ctx.createGain(); this._musicGain.gain.value = 0;
      this._musicGain.connect(this._masterGain);
      this._layers = {
        bass: this._layerGain(0.8), arp: this._layerGain(0.5), kick: this._layerGain(0.9),
        hat: this._layerGain(0.35), lead: this._layerGain(0), harm: this._layerGain(0),
      };
      // 切后台/回前台：恢复时续上 BGM，挂起时停调度器，避免补排一堆音符
      ctx.onstatechange = () => { try { this._onStateChange(); } catch (e) {} };
      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
      this._maybeStartMusic();
    } catch (e) { /* AudioContext 构造失败 / 参数异常：静默失败 */ }
  }

  _preload() {
    if (typeof Audio === 'undefined') return; // Node 等无 DOM 环境
    for (const name of SFX_NAMES) {
      if (this._pools[name]) continue;
      // 每个名字 3~4 个实例；高频音效多给一个
      this._pools[name] = Array.from({ length: HOT_SFX.has(name) ? 4 : 3 }, () => {
        const el = new Audio();
        el.preload = 'auto';
        el.src = 'assets/sfx/' + name + '.ogg'; // 相对项目根，由页面 http 提供
        return el;
      });
      this._rot[name] = 0;
      this._last[name] = -1e9;
      try { this._pools[name][0].load(); } catch (e) {}
    }
  }

  play(name, opts = {}) {
    try {
      if (!this.ready || !this._sfxEnabled) return;
      const pool = this._pools[name];
      if (!pool || pool.length === 0) return;
      // 同名高频音效 25ms 内只播一次，防止 300 敌人时爆音卡顿
      const t = nowMs();
      if (THROTTLED.has(name) && t - this._last[name] < 25) return;
      this._last[name] = t;
      // 轮转取实例；正在播就 currentTime=0 重播
      const i = this._rot[name] % pool.length;
      this._rot[name] = (i + 1) % pool.length;
      const el = pool[i];
      try { if (!el.paused) el.currentTime = 0; } catch (e) {}
      const vol = clamp(this._sfxVolume * (opts.volume == null ? 1 : opts.volume) * (SFX_VOLUME[name] || 0.5), 0, 1);
      const rate = opts.rate == null ? 1 : opts.rate;
      const vary = opts.vary !== false;
      el.volume = vol;
      el.playbackRate = clamp(rate * (vary ? 0.94 + Math.random() * 0.12 : 1), 0.5, 2);
      // opts.pan 忽略：HTMLAudioElement 无原生声像，保留参数不报错
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {}); // 文件缺失/自动播放拦截 → 静默
    } catch (e) { /* 未 init / 被禁用 / 素材缺失时静默失败 */ }
  }

  // ---- BGM 生命周期 ----
  startMusic() { this._musicWanted = true; try { this._maybeStartMusic(); } catch (e) {} }

  stopMusic() { this._musicWanted = false; try { this._haltMusic(true); } catch (e) {} }

  _maybeStartMusic() {
    try {
      if (this._musicWanted && this._musicEnabled && this.ready && this._musicGain && !this._musicPlaying) {
        this._startMusic();
      }
    } catch (e) {}
  }

  _startMusic() {
    const ctx = this._ctx;
    if (!ctx || this._musicPlaying) return;
    try {
      this._ensureNoise();
      this._musicPlaying = true;
      this._step = 0; // 8 小节 * 16 步 = 128 步循环
      this._nextTime = ctx.currentTime + 0.06;
      this._applyLayerMix();
      this._setMusicGainTarget(); // 淡入
      this._timer = setInterval(() => { try { this._scheduler(); } catch (e) {} }, 25);
      this._scheduler(); // 立刻排第一批，减少启动延迟
    } catch (e) { this._musicPlaying = false; }
  }

  // 停调度器 + 0.45s 淡出（已排程的 100ms 音符统一由 musicGain 收掉）
  _haltMusic(fade) {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this._musicPlaying = false;
    const ctx = this._ctx, g = this._musicGain && this._musicGain.gain;
    if (!fade || !ctx || !g) return;
    try {
      const t = ctx.currentTime;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + 0.45); // 平滑淡出，不咔哒
    } catch (e) {}
  }

  _onStateChange() {
    const ctx = this._ctx;
    if (!ctx) return;
    if (ctx.state === 'running') {
      if (!this._musicWanted || !this._musicEnabled) return;
      if (!this._musicPlaying) this._startMusic();
      else this._setMusicGainTarget();
    } else if (ctx.state === 'suspended' && this._musicPlaying) this._haltMusic(false); // 后台挂起停调度器
  }

  _layerGain(v) {
    const g = this._ctx.createGain();
    g.gain.value = v;
    g.connect(this._musicGain);
    return g;
  }

  _ensureNoise() {
    const ctx = this._ctx;
    if (!ctx || this._noiseBuf) return;
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
  }

  _bpm() { return BPM_BASE + (BPM_TOP - BPM_BASE) * this._intensity; }

  _scheduler() {
    const ctx = this._ctx;
    if (!ctx || !this._musicPlaying) return;
    try {
      const now = ctx.currentTime;
      // 后台节流导致 currentTime 跳变时重新对齐，避免瞬间补排大量音符
      if (this._nextTime < now - 0.25) this._nextTime = now + 0.05;
      let guard = 0;
      while (this._nextTime < now + 0.1 && guard++ < 32) { // 100ms lookahead
        this._scheduleStep(this._step, Math.max(this._nextTime, now + 0.005));
        this._nextTime += 15 / this._bpm(); // 60 / bpm / 4 = 16 分音符
        this._step = (this._step + 1) % 128;
      }
    } catch (e) {}
  }

  _scheduleStep(step, t) {
    try {
      const s = step % 16, bar = (step / 16) | 0, chord = bar % 4;
      const i = this._intensity, L = this._layers, sd = 15 / this._bpm();
      const root = CHORD_ROOTS[chord], tones = CHORD_TONES[chord];
      // bass：saw + 低通，固定音型
      const b = BASS_PATTERN[s];
      if (b >= 0) this._voice(t, L.bass, 'sawtooth', midiHz(root + b), 0, 0.26, sd * 1.6, 240 + 700 * i);
      // arp/pluck：square 短包络
      this._voice(t, L.arp, 'square', midiHz(root + 24 + tones[ARP_INDEX[s]]), 0, 0.075, sd * 0.9, 3800);
      // 底鼓：sine 频率下滑；4 踩 + 高强度加花
      if (s % 4 === 0 || (i > 0.5 && s === 14)) this._voice(t, L.kick, 'sine', 150, 45, 0.65, 0.24, 12000);
      // hats：反拍 8 分；intensity > 0.8 更密（16 分）
      if (i > 0.8 ? s % 2 === 0 : s % 4 === 2) this._hat(t, L.hat, s % 4 === 2 ? 1 : 0.55);
      // lead：intensity > 0.55 加入；> 0.8 再加一条三度和声
      if (i > 0.55) {
        const n = LEAD_PATTERN[s];
        if (n >= 0) this._voice(t, L.lead, 'square', midiHz(69 + n), 0, 0.09, sd * 1.2, 2200);
        if (n >= 0 && i > 0.8 && s % 2 === 0) this._voice(t, L.harm, 'triangle', midiHz(72 + n), 0, 0.05, sd * 1.2, 2200);
      }
    } catch (e) {}
  }

  // 通用振荡器音色；stop 后在 onended 里断开全部节点
  _voice(t, out, type, f0, f1, peak, dur, cut) {
    const ctx = this._ctx;
    if (!ctx || !out) return;
    try {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(1, f0), t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      f.type = 'lowpass'; f.Q.value = 4; f.frequency.value = cut || 20000;
      // 0.0001 起步避免指数渐变从 0 开始；短 attack 防咔哒
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.02);
      o.onended = () => { try { o.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {} };
    } catch (e) {}
  }

  // hihat：白噪声 buffer + highpass
  _hat(t, out, accent) {
    const ctx = this._ctx;
    if (!ctx || !out || !this._noiseBuf) return;
    try {
      const s = ctx.createBufferSource(), h = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = this._noiseBuf;
      h.type = 'highpass'; h.frequency.value = 7000;
      g.gain.setValueAtTime(Math.max(0.0001, 0.07 * accent), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045 + 0.02 * accent);
      s.connect(h); h.connect(g); g.connect(out);
      s.start(t); s.stop(t + 0.1);
      s.onended = () => { try { s.disconnect(); h.disconnect(); g.disconnect(); } catch (e) {} };
    } catch (e) {}
  }

  _musicTarget() { return this._musicEnabled && this._musicWanted ? this._musicVolume : 0; }

  _setMusicGainTarget() {
    const ctx = this._ctx, g = this._musicGain;
    if (!ctx || !g) return;
    try {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
      g.gain.setTargetAtTime(this._musicTarget(), t, 0.15); // 平滑调节，无突变
    } catch (e) {}
  }

  _setLayer(name, value) {
    const ctx = this._ctx, node = this._layers && this._layers[name];
    if (!ctx || !node) return;
    try { node.gain.setTargetAtTime(value, ctx.currentTime, 0.1); } catch (e) {}
  }

  _applyLayerMix() {
    const i = this._intensity;
    this._setLayer('bass', 0.72 + 0.18 * i); this._setLayer('arp', 0.5 + 0.35 * i); this._setLayer('kick', 0.9);
    this._setLayer('hat', 0.35 + 0.4 * i);
    this._setLayer('lead', i > 0.55 ? 0.55 + 0.35 * ((i - 0.55) / 0.45) : 0);
    this._setLayer('harm', i > 0.8 ? 0.45 + 0.3 * ((i - 0.8) / 0.2) : 0);
  }

  // ---- 参数设置 ----
  setIntensity(v) {
    try { this._intensity = clamp(Number(v) || 0, 0, 1); this._applyLayerMix(); } catch (e) {}
  }

  setSfxVolume(v) { this._sfxVolume = clamp(Number(v) || 0, 0, 1); }

  setMusicVolume(v) {
    this._musicVolume = clamp(Number(v) || 0, 0, 1); this._setMusicGainTarget();
  }

  setSfxEnabled(on) { this._sfxEnabled = !!on; }

  setMusicEnabled(on) {
    this._musicEnabled = !!on;
    try { if (on) this._maybeStartMusic(); else this._haltMusic(true); } catch (e) {}
  }

  getSfxVolume() { return this._sfxVolume; }
  getMusicVolume() { return this._musicVolume; }
}