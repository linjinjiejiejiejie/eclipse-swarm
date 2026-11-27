// 星蚀虫潮 · 一键公网分享
// 作用：启动本地游戏服务 + Cloudflare 快速隧道（无需账号），自动打印并复制公网链接。
// 用法： node tools/share.mjs [--port 8788]
// 停止： 按 Ctrl+C（会同时关掉游戏服务与隧道）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
};
const PORT = Number(arg('--port', '8788'));
const CF = path.join(ROOT, 'cloudflared.exe');
const LINK_FILE = path.join(ROOT, '分享链接.txt');

const C = {
  b: '\x1b[1m', dim: '\x1b[2m', cyan: '\x1b[36m', green: '\x1b[32m',
  yellow: '\x1b[33m', magenta: '\x1b[35m', red: '\x1b[31m', reset: '\x1b[0m',
};
const line = (s = '') => console.log(s);

function header() {
  line('');
  line(C.cyan + '  ============================================================' + C.reset);
  line(C.b + '              星 蚀 虫 潮  ·  公 网 分 享 模 式' + C.reset);
  line(C.cyan + '  ============================================================' + C.reset);
  line('');
}

function serverUp() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/', timeout: 1200 }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

function copyToClipboard(text) {
  try {
    const p = spawn('clip', [], { stdio: ['pipe', 'ignore', 'ignore'] });
    p.stdin.end(text);
  } catch (e) { /* 不影响主流程 */ }
}

async function main() {
  header();
  if (!fs.existsSync(CF)) {
    line(C.red + '  [!] 缺少 cloudflared.exe（隧道客户端）。' + C.reset);
    line('      请把它放到： ' + CF);
    line('      下载地址： https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe');
    line('');
    process.exit(1);
  }

  // 1) 本地游戏服务
  let serverProc = null;
  if (await serverUp()) {
    line(C.green + `  [1/2] 本地游戏服务已在运行： http://127.0.0.1:${PORT}/` + C.reset);
  } else {
    line(C.yellow + `  [1/2] 启动本地游戏服务（端口 ${PORT}）…` + C.reset);
    serverProc = spawn(process.execPath, ['server.mjs', '--port', String(PORT), '--no-open'], {
      cwd: ROOT, stdio: 'ignore',
    });
    let ok = false;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 300));
      if (await serverUp()) { ok = true; break; }
    }
    if (!ok) {
      line(C.red + '  [!] 本地服务启动失败，请检查端口是否被占用：node server.mjs --port 8789' + C.reset);
      process.exit(1);
    }
    line(C.green + `        本地服务就绪： http://127.0.0.1:${PORT}/` + C.reset);
  }

  // 2) Cloudflare 快速隧道
  line(C.yellow + '  [2/2] 建立公网隧道（约 5~15 秒）…' + C.reset);
  const cf = spawn(CF, ['tunnel', '--url', `http://127.0.0.1:${PORT}`, '--no-autoupdate', '--loglevel', 'info'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });

  let printed = false;
  const onData = (buf) => {
    const text = buf.toString();
    const m = text.match(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com/);
    if (m && !printed) {
      printed = true;
      const url = m[0];
      const stamp = new Date().toLocaleString('zh-CN');
      fs.writeFileSync(LINK_FILE, `${url}\n（生成时间：${stamp}；本机开着这个窗口就有效）\n`, 'utf8');
      copyToClipboard(url);
      line('');
      line(C.cyan + '  ------------------------------------------------------------' + C.reset);
      line(C.b + C.green + '   公 网 链 接 （直接发给别人，手机/电脑浏览器都能玩）：' + C.reset);
      line('');
      line(C.b + C.magenta + '     ' + url + C.reset);
      line('');
      line(C.dim + '   已自动复制到剪贴板，也写入了： 分享链接.txt' + C.reset);
      line(C.cyan + '  ------------------------------------------------------------' + C.reset);
      line('');
      line('  · 只要这个窗口开着、电脑不休眠，链接就一直有效；关掉窗口链接立即失效。');
      line('  · 每次重启会生成新的随机链接。');
      line('  · 停止分享：按 Ctrl+C。');
      line('');
    }
  };
  cf.stdout.on('data', onData);
  cf.stderr.on('data', onData);

  cf.on('exit', (code) => {
    line(C.red + `\n  [!] 隧道进程退出（code=${code}），链接已失效。可重新运行本脚本。` + C.reset);
    if (serverProc) serverProc.kill();
  });

  const shutdown = () => {
    line('\n  正在关闭分享…');
    try { cf.kill(); } catch (e) { /* ignore */ }
    if (serverProc) { try { serverProc.kill(); } catch (e) { /* ignore */ } }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  setTimeout(() => {
    if (!printed) {
      line(C.red + '  [!] 15 秒内没拿到公网链接，可能是网络受限。' + C.reset);
      line('      可换网络重试，或改用局域网分享：node server.mjs 后让同一 WiFi 的人访问本机 IP。');
      line('');
    }
  }, 15000);
}

main();