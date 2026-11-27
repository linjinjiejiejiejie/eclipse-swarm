// 星蚀虫潮 · 应用入口：状态机 / 主循环 / 输入分发 / 存档 / 无头自动对局
import { Input, Viewport, Assets, Camera, clamp } from './core.js';
import { IMAGE_MANIFEST, FONT_MANIFEST } from './assets.js';
import { AudioSystem } from './audio.js';
import { Renderer } from './render.js';
import { Game } from './game.js';
import { loadSave, writeSave, coinsForRun, resetSave } from './save.js';
import { botThink, botChoose } from './bot.js';
import * as UI from './ui.js';
import { CONFIG, SHIPS as SHIPS_DEF, META_UPGRADES as META_DEF, WEAPON_ORDER, PASSIVE_ORDER } from './data.js';

const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
const IS_HEADLESS = params.get('headless') === '1';
const AUTOPLAY = params.get('autoplay') === '1' || params.get('bot') === '1';

// 快进/无头模拟时用的静音音频桩（避免几千次 WebAudio/HTMLAudio 触发把主线程拖死）
const SILENT_AUDIO = {
  play() {}, init() {}, startMusic() {}, stopMusic() {},
  setIntensity() {}, setSfxVolume() {}, setMusicVolume() {},
  setSfxEnabled() {}, setMusicEnabled() {}, ready: false,
};

class App {
  constructor() {
    this.canvas = document.getElementById('game');
    this.view = new Viewport(this.canvas);
    this.input = new Input(window);
    this.assets = new Assets();
    this.audio = new AudioSystem();
    this.save = loadSave();
    this.state = 'loading';
    this.loadProgress = 0;
    this.uiButtons = [];
    this.levelCardRects = null;
    this.choices = null;
    this.levelSel = 0;
    this.anim = 0;
    this.acc = 0;
    this.last = 0;
    this.errors = [];
    this.botMode = AUTOPLAY;
    this.game = null;
    this.result = null;
    this.fps = 60;
    this.audioReady = false;
    this.mouse = { x: -1, y: -1 };
    this.errCount = 0;
    this.freeze = params.get('freeze') === '1';
    // 静帧模式：只渲染前几帧就停笔，让无头浏览器截图不再逐帧重绘冻结世界
    this.still = params.get('still') === '1';
    this.renderedFrames = 0;
    window.__app = this;
    window.addEventListener('error', (e) => this.errors.push('window.error: ' + (e.message || e.error)));
    window.addEventListener('unhandledrejection', (e) => this.errors.push('unhandled: ' + ((e.reason && e.reason.stack) || e.reason)));
    window.addEventListener('resize', () => this.view.resize());
    // 音频必须在用户手势中初始化
    const gesture = () => this.ensureAudio();
    window.addEventListener('pointerdown', gesture);
    window.addEventListener('keydown', gesture);
    // 静帧/无头模式也需要渲染循环持续消耗无头浏览器的虚拟时间，否则会在素材加载完成前就被截图
    this.deferLoop = false;
    if (!this.deferLoop) requestAnimationFrame(this.loop);
  }

  async boot() {
    await this.assets.loadImages(IMAGE_MANIFEST, (done, total) => {
      this.loadProgress = (done / total) * 0.92;
    });
    await this.assets.loadFonts(FONT_MANIFEST);
    this.loadProgress = 1;
    this.applySettings();
    this.renderer = new Renderer(this.assets, this.view);
    this.camera = new Camera();
    if (IS_HEADLESS) {
      this.state = 'headless';
      this.runHeadless();
      return;
    }
    this.state = 'menu';
    // 调试/截图参数：?screen=hangar|codex|settings|credits|menu|pause|levelup|result|play&ff=秒数&god=1&seed=
    const screen = params.get('screen');
    const ff = Number(params.get('ff') || 0);
    if (AUTOPLAY || screen || ff > 0) {
      this.startRun();
      if (ff > 0) this.fastForward(ff);
      // 截图用：直接把虫后摆到玩家面前
      if (params.get('boss') === '1' && this.game && !this.game.boss) {
        const g = this.game;
        g.spawnBossNow();
        g.boss.x = g.player.x + 330;
        g.boss.y = g.player.y - 30;
        g.flash = 0;
        g.player.hurtFlash = 0;
        this.camera.x = g.player.x;
        this.camera.y = g.player.y;
      }
      if (screen && screen !== 'play') this.setScreen(screen);
      else if (AUTOPLAY || ff > 0) this.state = 'playing';
    }
    // 静帧模式下此刻才开始渲染循环（此时目标状态已就绪）
    if (this.deferLoop) requestAnimationFrame(this.loop);
  }

  // 快进若干秒（用机器人代打），用于截图/验证后期画面
  fastForward(secs) {
    const g = this.game;
    if (!g) return;
    if (params.get('god') === '1') g.player.takeDamage = () => false;
    const realAudio = g.audio;
    g.audio = SILENT_AUDIO;
    const step = 1 / 60;
    const frames = Math.ceil(secs / step);
    for (let i = 0; i < frames; i++) {
      botThink(g);
      g.update(step);
      let guard = 0;
      while (g.pendingLevels > 0 && guard++ < 20) {
        const ch = botChoose(g);
        if (!ch) { g.pendingLevels = 0; break; }
        g.applyChoice(ch);
      }
      if (g.ended) break;
    }
    this.camera.x = g.player.x;
    this.camera.y = g.player.y;
    // 静帧截图用：清掉快进过程中残留的全屏闪白/受击红屏
    g.flash = 0;
    g.player.hurtFlash = 0;
    g.audio = realAudio;
    this.acc = 0;
  }

  setScreen(name) {
    if (name === 'menu') { this.state = 'menu'; this.game = null; return; }
    if (['hangar', 'codex', 'settings', 'credits'].includes(name)) { this.state = name; return; }
    if (!this.game) return;
    if (name === 'pause') { this.state = 'paused'; return; }
    if (name === 'levelup') {
      if (!this.choices) this.choices = this.game.rollChoices(3);
      this.state = 'levelup';
      return;
    }
    if (name === 'result') {
      this.game.ended = 'dead';
      this.game.player.hp = 0;
      this.finishRun();
      return;
    }
    if (name === 'play') this.state = 'playing';
  }

  ensureAudio() {
    if (this.audioReady) return;
    this.audioReady = true;
    try {
      this.audio.init();
      if (this.save && this.save.settings.musicOn) this.audio.startMusic();
      this.applySettings();
    } catch (e) { /* 音频不可用时静默 */ }
  }

  applySettings() {
    const s = this.save.settings;
    try {
      this.audio.setSfxVolume(s.sfx);
      this.audio.setMusicVolume(s.music);
      this.audio.setSfxEnabled(s.sfxOn);
      this.audio.setMusicEnabled(s.musicOn);
    } catch (e) { /* ignore */ }
  }

  // ───────── 主循环 ─────────
  loop = (ts) => {
    requestAnimationFrame(this.loop);
    if (!this.last) this.last = ts;
    let dt = (ts - this.last) / 1000;
    this.last = ts;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.1);
    this.fps = this.fps * 0.9 + (1 / Math.max(dt, 0.0001)) * 0.1;
    if (this.state !== 'headless' && typeof document !== 'undefined') {
      document.title = `星蚀虫潮 [${this.state}] e${this.errors.length}`;
    }
    this.frame(dt);
  };

  frame(dt) {
    this.anim += dt;
    if (this.view && this.input) this.mouse = this.view.mouseLogical(this.input);
    try {
      this.update(dt);
      // 静帧模式：加载页照常渲染；进入目标状态后再画几帧就停笔（无头截图省 CPU）
      const stillLoading = this.state === 'loading';
      if (!this.still || stillLoading || this.renderedFrames < 5) {
        this.render(dt);
        if (!stillLoading) this.renderedFrames++;
      }
    } catch (e) {
      const msg = String((e && e.stack) || e);
      this.errors.push(msg);
      if (this.errors.length < 40) console.error(e);
      this.state = 'menu';
    }
    this.input.endFrame();
  }

  // ───────── 状态更新 ─────────
  update(dt) {
    const inp = this.input;
    if (inp.pressed('KeyM')) {
      const s = this.save.settings;
      s.sfxOn = !s.sfxOn;
      s.musicOn = s.sfxOn;
      this.applySettings();
      writeSave(this.save);
    }
    if (inp.pressed('Escape')) {
      if (this.state === 'playing') this.state = 'paused';
      else if (this.state === 'paused') this.state = 'playing';
      else if (this.state === 'levelup') { /* 升级时不可跳过 */ }
      else if (this.state !== 'loading' && this.state !== 'headless') this.state = 'menu';
    }
    if (inp.mouse.clicked) this.handleClick();

    switch (this.state) {
      case 'menu':
        if (inp.pressed('Enter') || inp.pressed('Space')) this.startRun();
        break;
      case 'playing':
        if (!this.freeze) this.updatePlaying(dt);
        break;
      case 'levelup':
        this.updateLevelUp();
        break;
      case 'paused':
        if (inp.pressed('Enter')) this.state = 'playing';
        break;
      case 'result':
        if (inp.pressed('KeyR')) this.startRun();
        else if (inp.pressed('Enter')) { this.state = 'menu'; this.game = null; }
        break;
      default:
        break;
    }
  }

  updatePlaying(dt) {
    const g = this.game;
    if (!g) { this.state = 'menu'; return; }
    if (this.botMode) botThink(g);
    const step = 1 / 60;
    this.acc += dt;
    let guard = 0;
    while (this.acc >= step && guard++ < 6) {
      g.update(step);
      this.acc -= step;
      if (g.pendingLevels > 0) break;
      if (g.ended) break;
    }
    this.camera.update(dt, g.player.x, g.player.y);
    if (g.ended) this.finishRun();
    else if (g.pendingLevels > 0) this.openLevelUp();
  }

  updateLevelUp() {
    const inp = this.input;
    let pickIdx = -1;
    if (inp.pressed('Digit1') || inp.pressed('Numpad1')) pickIdx = 0;
    if (inp.pressed('Digit2') || inp.pressed('Numpad2')) pickIdx = 1;
    if (inp.pressed('Digit3') || inp.pressed('Numpad3')) pickIdx = 2;
    if (inp.pressed('ArrowLeft') || inp.pressed('KeyA')) this.levelSel = (this.levelSel + 2) % 3;
    if (inp.pressed('ArrowRight') || inp.pressed('KeyD')) this.levelSel = (this.levelSel + 1) % 3;
    if (inp.pressed('Enter') || inp.pressed('Space')) pickIdx = this.levelSel;
    if (this.botMode) {
      const pick = botChoose(this.game);
      const idx = this.choices ? this.choices.indexOf(pick) : -1;
      pickIdx = idx >= 0 ? idx : 0;
    }
    if (pickIdx >= 0) this.chooseLevel(pickIdx);
  }

  // ───────── 点击 / UI 按钮 ─────────
  handleClick() {
    const m = this.view.mouseLogical(this.input);
    if (this.state === 'levelup' && this.levelCardRects) {
      for (const r of this.levelCardRects) {
        if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
          this.chooseLevel(r.index);
          return;
        }
        if (m.x >= r.x - 8 && m.x <= r.x + r.w + 8 && m.y >= r.y - 8 && m.y <= r.y + r.h + 8) {
          this.levelSel = r.index;
        }
      }
      return;
    }
    for (const b of this.uiButtons) {
      if (m.x < b.x || m.x > b.x + b.w || m.y < b.y || m.y > b.y + b.h) continue;
      if (b.disabled) return;
      this.onButton(b, m);
      return;
    }
  }

  onButton(b, m) {
    const s = this.save;
    if (!b.slider) this.audio.play('click', { volume: 0.5 });
    const id = b.id;
    if (id === 'start' || id === 'again' || id === 'restart') return this.startRun();
    if (id === 'hangar') { this.state = 'hangar'; return; }
    if (id === 'codex') { this.state = 'codex'; return; }
    if (id === 'settings') { this.state = 'settings'; return; }
    if (id === 'credits') { this.state = 'credits'; return; }
    if (id === 'back') { this.audio.play('click', { volume: 0.4 }); this.state = 'menu'; return; }
    if (id === 'resume') { this.state = 'playing'; return; }
    if (id === 'toMenu') { this.state = 'menu'; this.game = null; this.audio.setIntensity(0); return; }
    if (id === 'toggleSfx') {
      s.settings.sfxOn = !s.settings.sfxOn;
      this.applySettings(); writeSave(s); return;
    }
    if (id === 'toggleMusic') {
      s.settings.musicOn = !s.settings.musicOn;
      this.applySettings();
      if (s.settings.musicOn) this.audio.startMusic(); else this.audio.stopMusic();
      writeSave(s); return;
    }
    if (id === 'resetSave') {
      if (this.confirmReset) {
        resetSave();
        this.save = loadSave();
        this.applySettings();
        this.confirmReset = false;
      } else {
        this.confirmReset = true;
        setTimeout(() => (this.confirmReset = false), 2600);
      }
      return;
    }
    if (id === 'volSfx' || id === 'volMusic') {
      const v = clamp((m.x - b.x) / b.w, 0, 1);
      if (id === 'volSfx') s.settings.sfx = v; else s.settings.music = v;
      this.applySettings(); writeSave(s); return;
    }
    if (id.startsWith('ship_')) {
      const shipId = id.slice(5);
      const ship = SHIPS_DEF[shipId];
      if (!ship) return;
      const unlocked = !ship.cost || s.unlocks[shipId] || shipId === 'recon';
      if (unlocked) {
        s.ship = shipId;
        writeSave(s);
      } else if (s.coins >= ship.cost) {
        s.coins -= ship.cost;
        s.unlocks[shipId] = true;
        s.ship = shipId;
        this.audio.play('levelup', { volume: 0.8 });
        writeSave(s);
      }
      return;
    }
    if (id.startsWith('meta_')) {
      const upId = id.slice(5);
      const up = META_DEF.find((u) => u.id === upId);
      if (!up) return;
      const lv = s.meta[upId] || 0;
      if (lv >= up.maxLevel) return;
      const cost = up.cost(lv);
      if (s.coins >= cost) {
        s.coins -= cost;
        s.meta[upId] = lv + 1;
        this.audio.play('levelup', { volume: 0.8 });
        writeSave(s);
      }
      return;
    }
  }

  // ───────── 一局生命周期 ─────────
  startRun() {
    this.ensureAudio();
    const seed = (Math.random() * 1e9) | 0;
    this.game = new Game({
      audio: this.audio,
      seed,
      meta: this.save.meta,
      shipId: this.save.ship || 'recon',
    });
    // 调试/截图参数：直接给一套满配 Build、或直接把时间推到 BOSS 前
    if (params.get('build') === '1') {
      const g = this.game;
      for (const id of WEAPON_ORDER) g.player.addWeapon(id, 4);
      for (const id of PASSIVE_ORDER) g.player.addPassive(id);
      g.player.hp = g.player.maxHp;
    }
    if (params.get('boss') === '1') this.game.time = CONFIG.bossTime - 0.4;
    this.game.input = this.input;
    this.game.camera = this.camera;
    this.camera.x = 0;
    this.camera.y = 0;
    this.camera.shake = 0;
    this.acc = 0;
    this.choices = null;
    this.levelCardRects = null;
    this.result = null;
    this.state = 'playing';
    this.audio.startMusic();
    this.audio.setIntensity(0);
  }

  openLevelUp() {
    const g = this.game;
    if (!g) return;
    this.choices = g.rollChoices(3);
    this.levelSel = 0;
    this.state = 'levelup';
  }

  chooseLevel(i) {
    const g = this.game;
    if (!g || !this.choices) return;
    const ch = this.choices[i];
    if (!ch) return;
    g.applyChoice(ch);
    this.choices = null;
    this.levelCardRects = null;
    if (g.pendingLevels > 0) this.openLevelUp();
    else { this.state = 'playing'; this.acc = 0; }
  }

  finishRun() {
    const g = this.game;
    if (!g || this.result) return;
    const victory = g.ended === 'victory';
    const time = victory ? CONFIG.runDuration : g.time;
    const earned = g.coinsRun + coinsForRun(time, g.player.kills, g.player.level);
    const s = this.save;
    s.coins += earned;
    s.stats.runs++;
    s.stats.kills += g.player.kills;
    s.stats.coinsEarned += earned;
    if (time >= s.best.time) {
      s.best.time = time;
      s.best.kills = Math.max(s.best.kills, g.player.kills);
      s.best.level = Math.max(s.best.level, g.player.level);
    }
    writeSave(s);
    this.result = {
      victory,
      time,
      kills: g.player.kills,
      level: g.player.level,
      damage: g.stats.damage,
      coins: earned,
      ship: g.player.ship.name,
    };
    this.state = 'result';
    this.audio.setIntensity(0);
  }

  // ───────── 渲染 ─────────
  render(dt) {
    this.uiButtons = [];
    const ctx = this.view.begin();
    const st = this.state;
    if (st === 'loading') { UI.drawLoading(this); return; }
    if (st === 'headless') return;
    if (['menu', 'hangar', 'codex', 'settings', 'credits'].includes(st)) {
      this.renderer.drawMenuBackdrop(dt);
      UI.drawMenu(this);
      if (st === 'hangar') UI.drawHangar(this);
      else if (st === 'codex') UI.drawCodex(this);
      else if (st === 'settings') UI.drawSettings(this);
      else if (st === 'credits') UI.drawCredits(this);
      return;
    }
    const g = this.game;
    if (!g) { UI.drawMenu(this); return; }
    this.renderer.draw(g, this.camera, dt);
    UI.drawHUD(this);
    if (st === 'levelup') UI.drawLevelUp(this);
    else if (st === 'paused') UI.drawPause(this);
    else if (st === 'result') UI.drawResult(this);
    if (params.get('debug') === '1') this.drawDebug(ctx);
  }

  drawDebug(ctx) {
    ctx.save();
    ctx.font = '12px monospace';
    ctx.fillStyle = '#8affc1';
    const g = this.game;
    const lines = [
      `fps ${this.fps.toFixed(0)}  enemies ${g.enemies.length}  bullets ${g.bullets.length}  eb ${g.ebullets.length}`,
      `pickups ${g.pickups.length}  particles ${g.particles.length}  mines ${g.mines.length}`,
      `t ${g.time.toFixed(1)}  lv ${g.player.level}  xp ${g.player.xp}/${g.player.xpNext}  dmg ${Math.round(g.stats.damage)}`,
    ];
    lines.forEach((l, i) => ctx.fillText(l, 12, 600 + i * 16));
    ctx.restore();
  }

  // ───────── 无头自动对局（浏览器内自动化验证） ─────────
  runHeadless() {
    const seed = Number(params.get('seed') || 7);
    const secs = Number(params.get('secs') || CONFIG.runDuration);
    const report = { seed, secs, errors: [], levelUps: 0, frames: 0, timeline: [], result: null, ms: 0 };
    const t0 = performance.now();
    const writeOut = () => {
      const el = document.getElementById('report');
      if (el) el.textContent = JSON.stringify(report);
      document.title = 'DONE';
    };
    try {
      const g = new Game({ audio: SILENT_AUDIO, seed, meta: this.save.meta, shipId: this.save.ship || 'recon' });
      g.input = { left: false, right: false, up: false, downKey: false, pressed: () => false };
      g.botMove = { x: 0, y: 0 };
      this.game = g;
      const step = 1 / 60;
      const maxFrames = Math.ceil(secs / step);
      for (let i = 0; i < maxFrames; i++) {
        botThink(g);
        g.update(step);
        while (g.pendingLevels > 0) {
          const ch = botChoose(g);
          if (!ch) { g.pendingLevels = 0; break; }
          g.applyChoice(ch);
          report.levelUps++;
        }
        report.frames = i + 1;
        if (i % 1800 === 0) {
          report.timeline.push({
            t: Math.round(g.time), lv: g.player.level, kills: g.player.kills,
            hp: Math.round(g.player.hp), en: g.enemies.length,
            dmg: Math.round(g.stats.damage), w: g.player.weapons.size,
          });
          writeOut();
        }
        if (g.ended) break;
      }
      report.result = {
        ended: g.ended, time: +g.time.toFixed(1), level: g.player.level, kills: g.player.kills,
        damage: Math.round(g.stats.damage), hp: Math.round(g.player.hp),
        hitsTaken: g.stats.hitsTaken || 0, damageTaken: Math.round(g.stats.damageTaken || 0),
        weapons: [...g.player.weapons].map(([id, rt]) => id + ':' + rt.level),
        passives: [...g.player.passives].map(([id, lv]) => id + ':' + lv),
        enemies: g.enemies.length, pendingLevels: g.pendingLevels,
      };
    } catch (e) {
      report.errors.push(String((e && e.stack) || e));
    }
    report.ms = Math.round(performance.now() - t0);
    report.errors.push(...this.errors);
    writeOut();
    return report;
  }
}

const app = new App();
app.boot();

export { App };