// 星蚀虫潮 · 无头 Chrome 截图/自检工具
// 用法： node tools/screenshot.mjs [--url http://127.0.0.1:8788/] [--out screenshots/shot.png] [--querystring "..."] [--budget 9000] [--size 1600,900]
import { spawn } from 'node:child_process';
import { mkdirSync, existsSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

const URL_BASE = arg('--url', 'http://127.0.0.1:8788/');
const OUT = path.resolve(ROOT, arg('--out', 'screenshots/shot.png'));
const QUERY = arg('--querystring', 'autoplay=1&bot=1&debug=1');
const BUDGET = arg('--budget', '9000');
const SIZE = arg('--size', '1600,900');
// 临时文件（浏览器配置/临时目录）全部放在项目目录内，不落到 C 盘用户临时目录
const TMP_DIR = path.resolve(ROOT, '.tmp');
const USER_DATA = path.join(TMP_DIR, 'shot-profile');
const CHILD_ENV = { ...process.env, TEMP: TMP_DIR, TMP: TMP_DIR };

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((p) => existsSync(p));
if (!chrome) {
  console.error('未找到 Chrome / Edge 浏览器');
  process.exit(1);
}
mkdirSync(path.dirname(OUT), { recursive: true });
mkdirSync(USER_DATA, { recursive: true });

const url = URL_BASE + (QUERY ? (URL_BASE.includes('?') ? '&' : '?') + QUERY : '');
const args = [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--mute-audio',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--user-data-dir=' + USER_DATA,
  '--window-size=' + SIZE,
  '--virtual-time-budget=' + BUDGET,
  '--screenshot=' + OUT,
  url,
];
console.log('启动浏览器：', chrome);
console.log('目标页面：', url);

const child = spawn(chrome, args, { stdio: 'ignore', env: CHILD_ENV });
child.on('exit', (code) => {
  try { rmSync(TMP_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  if (existsSync(OUT)) {
    const size = statSync(OUT).size;
    console.log(`截图完成： ${OUT} (${(size / 1024).toFixed(1)} KB)  exit=${code}`);
    process.exit(0);
  } else {
    console.error('截图失败，未生成文件');
    process.exit(1);
  }
});
setTimeout(() => {
  console.error('超时，强制结束浏览器');
  try { child.kill(); } catch (e) {}
  process.exit(1);
}, Number(BUDGET) + 30000);