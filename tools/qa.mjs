// 星蚀虫潮 · 浏览器端自动化 QA：无头 Chrome 跑页面，读取 title / 启动错误 / 无头对局报告
// 用法： node tools/qa.mjs [--url http://127.0.0.1:8788/]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
};
const BASE = arg('--url', 'http://127.0.0.1:8788/');
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => existsSync(p));
if (!CHROME) {
  console.error('未找到 Chrome / Edge');
  process.exit(1);
}
// 临时文件（浏览器配置/临时目录）全部放在项目目录内，绝不落到 C 盘用户临时目录
const TMP_DIR = path.join(ROOT, '.tmp');
const PROFILE_ROOT = path.join(TMP_DIR, 'qa-profiles');
mkdirSync(PROFILE_ROOT, { recursive: true });
const CHILD_ENV = { ...process.env, TEMP: TMP_DIR, TMP: TMP_DIR };
function cleanupTmp() {
  try { rmSync(TMP_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}

let seq = 0;
function runDom(query, budget = 8000) {
  const profile = path.join(PROFILE_ROOT, 'p' + process.pid + '-' + seq++);
  mkdirSync(profile, { recursive: true });
  const url = BASE + query;
  const r = spawnSync(
    CHROME,
    [
      '--headless=new', '--disable-gpu', '--no-first-run', '--mute-audio',
      '--disable-crash-reporter', '--disable-breakpad',
      '--user-data-dir=' + profile, '--window-size=1600,900',
      '--virtual-time-budget=' + budget, '--dump-dom', url,
    ],
    { encoding: 'utf8', timeout: 180000, maxBuffer: 64 * 1024 * 1024, env: CHILD_ENV }
  );
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  const dom = (r.stdout || '') + '';
  const title = (dom.match(/<title>([\s\S]*?)<\/title>/) || [, ''])[1].trim();
  const errBox = (dom.match(/<div id="boot-error"[^>]*>([\s\S]*?)<\/div>/) || [, ''])[1].trim();
  const report = (dom.match(/<pre id="report">([\s\S]*?)<\/pre>/) || [, ''])[1].trim();
  return { query, title, errBox, report, error: r.error ? String(r.error.message).slice(0, 120) : null, domLen: dom.length };
}

// 预热：Chrome 首次启动（配置文件创建/杀软扫描）会明显变慢，先跑一次丢弃结果
runDom('?still=1', 20000);

const cases = [
  { q: '?still=1', budget: 9000, want: 'menu' },
  { q: '?screen=hangar&still=1', budget: 9000, want: 'hangar' },
  { q: '?screen=codex&still=1', budget: 9000, want: 'codex' },
  { q: '?screen=settings&still=1', budget: 9000, want: 'settings' },
  { q: '?screen=credits&still=1', budget: 9000, want: 'credits' },
  { q: '?screen=levelup&ff=90&seed=5&still=1', budget: 12000, want: 'levelup' },
  { q: '?screen=result&ff=150&seed=5&still=1', budget: 12000, want: 'result' },
  { q: '?bot=1&ff=60&seed=5&freeze=1&still=1', budget: 12000, want: 'playing' },
  { q: '?bot=1&ff=300&god=1&seed=5&freeze=1&still=1', budget: 15000, want: 'playing' },
  { q: '?headless=1&seed=7&secs=120', budget: 60000, want: 'headless' },
];

let fail = 0;
for (const c of cases) {
  let r = runDom(c.q, c.budget);
  const good = (x) => (c.want === 'headless' ? x.report.length > 20 : x.title.includes('[' + c.want + ']')) && !x.errBox;
  if (!good(r)) {
    // 偶发：Chrome 冷启动/配置目录竞争导致页面还没跑完，重试一次（给双倍预算）
    r = runDom(c.q, Math.max(c.budget * 2, 25000));
  }
  const ok = c.want === 'headless' ? r.report.length > 20 : r.title.includes('[' + c.want + ']');
  const clean = !r.errBox;
  if (!ok || !clean) fail++;
  console.log(
    `${ok && clean ? 'PASS' : 'FAIL'}  ${(c.q || '(menu)').padEnd(40)} title="${r.title}" bootError=${r.errBox ? '"' + r.errBox.slice(0, 160) : 'none'}"` +
    (r.error ? ` spawnErr=${r.error}` : '')
  );
  if (c.want === 'headless' && r.report) {
    try {
      const j = JSON.parse(r.report);
      console.log(`       无头对局: ${j.frames} 帧 / ${j.result ? j.result.time + 's' : '?'} / 等级 ${j.result ? j.result.level : '?'} / 击杀 ${j.result ? j.result.kills : '?'} / 错误 ${j.errors.length} 条`);
      if (j.errors && j.errors.length) { console.log('       errors:', j.errors.slice(0, 3).join(' | ').slice(0, 400)); fail++; }
    } catch (e) {
      console.log('       报告 JSON 解析失败:', r.report.slice(0, 200));
      fail++;
    }
  }
}
console.log(fail === 0 ? '\n[PASS] 浏览器端 QA 全部通过' : `\n[FAIL] ${fail} 个用例失败`);
cleanupTmp();
process.exit(fail === 0 ? 0 : 1);