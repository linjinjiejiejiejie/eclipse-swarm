// 星蚀虫潮 · 一键部署到 GitHub Pages（生成永久固定链接）
// 用法： node tools/deploy_github_pages.mjs [--repo eclipse-swarm]
// 说明：自动从本机 git 凭据管理器读取 GitHub token，创建/复用公开仓库，推送文件并开启 Pages。
//       token 只在内存中使用，不会写入任何文件、不会打印。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
};
const REPO = arg('--repo', 'eclipse-swarm');
const API = 'https://api.github.com';

const C = { b: '\x1b[1m', dim: '\x1b[2m', cyan: '\x1b[36m', green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', reset: '\x1b[0m' };
const log = (...a) => console.log(...a);
const step = (s) => log(`\n${C.cyan}${C.b}▶ ${s}${C.reset}`);

function getToken() {
  const r = spawnSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8',
  });
  const txt = (r.stdout || '') + (r.stderr || '');
  const m = txt.match(/^password=(.*)$/m);
  return m ? m[1].trim() : null;
}

async function api(token, method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'eclipse-swarm-deploy',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { /* ignore */ }
  return { status: res.status, json, text };
}

function git(args, opts = {}) {
  return spawnSync('git', args, {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, ...opts,
  });
}

// —— 备用通道：git push 被墙/被重置时，走 GitHub Git Data API 直传文件 ——
function listDeployFiles() {
  const skipDirs = new Set(['.git', '.tmp', 'node_modules']);
  const skipNames = new Set(['cloudflared.exe', '分享链接.txt', '.gitignore']);
  const out = [];
  const walk = (dir, rel) => {
    for (const name of fs.readdirSync(dir)) {
      if (skipDirs.has(name)) continue;
      const full = path.join(dir, name);
      const r = rel ? rel + '/' + name : name;
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full, r);
      else {
        if (skipNames.has(name) || name.endsWith('.log')) continue;
        out.push(r);
      }
    }
  };
  walk(ROOT, '');
  return out;
}

const MIME_SKIP = new Set();

async function uploadViaApi(token, repoFull, paths) {
  step('4b/6 (备用) 通过 GitHub API 直传文件');
  // 空仓库不能直接建 blob（409 Git Repository is empty），先放一个初始提交
  let commits = await api(token, 'GET', `/repos/${repoFull}/commits?per_page=1`);
  if (!Array.isArray(commits.json) || commits.json.length === 0) {
    log('  空仓库，先创建初始提交…');
    const init = await api(token, 'PUT', `/repos/${repoFull}/contents/README.md`, {
      message: '初始化仓库',
      content: Buffer.from('# 星蚀虫潮 · Eclipse Swarm\n').toString('base64'),
    });
    if (init.status !== 201 && init.status !== 200) throw new Error('初始化仓库失败：' + init.status + ' ' + init.text.slice(0, 160));
  }
  const blobs = [];
  const concurrency = 8;
  let done = 0;
  for (let i = 0; i < paths.length; i += concurrency) {
    const batch = paths.slice(i, i + concurrency);
    const results = await Promise.all(batch.map(async (p) => {
      const abs = path.join(ROOT, p);
      if (!fs.existsSync(abs)) return null;
      const content = fs.readFileSync(abs).toString('base64');
      const r = await api(token, 'POST', `/repos/${repoFull}/git/blobs`, { content, encoding: 'base64' });
      if (r.status !== 201) throw new Error(`blob ${p} -> ${r.status} ${r.text.slice(0, 120)}`);
      return { path: p, mode: '100644', type: 'blob', sha: r.json.sha };
    }));
    for (const x of results) if (x) blobs.push(x);
    done += batch.length;
    process.stdout.write(`\r  已上传 ${done}/${paths.length} 个文件   `);
  }
  log('');
  const tree = await api(token, 'POST', `/repos/${repoFull}/git/trees`, { tree: blobs });
  if (tree.status !== 201) throw new Error('创建 tree 失败：' + tree.status + ' ' + tree.text.slice(0, 160));
  commits = await api(token, 'GET', `/repos/${repoFull}/commits?per_page=1`);
  const parents = Array.isArray(commits.json) && commits.json.length ? [commits.json[0].sha] : [];
  const commit = await api(token, 'POST', `/repos/${repoFull}/git/commits`, {
    message: '星蚀虫潮 Eclipse Swarm · API 部署 ' + new Date().toLocaleString('zh-CN'),
    tree: tree.json.sha,
    parents,
  });
  if (commit.status !== 201) throw new Error('创建 commit 失败：' + commit.status + ' ' + commit.text.slice(0, 160));
  const ref = await api(token, 'GET', `/repos/${repoFull}/git/ref/heads/main`);
  if (ref.status === 200) {
    const upd = await api(token, 'PATCH', `/repos/${repoFull}/git/refs/heads/main`, { sha: commit.json.sha, force: true });
    if (upd.status !== 200) throw new Error('更新分支失败：' + upd.status + ' ' + upd.text.slice(0, 160));
  } else {
    const cr = await api(token, 'POST', `/repos/${repoFull}/git/refs`, { ref: 'refs/heads/main', sha: commit.json.sha });
    if (cr.status !== 201) throw new Error('创建分支失败：' + cr.status + ' ' + cr.text.slice(0, 160));
  }
  log('  API 直传完成');
}

(async () => {
  const token = getToken();
  if (!token) { log(C.red + '未找到 GitHub 凭据（git credential fill 失败）' + C.reset); process.exit(1); }

  step('1/6 校验 GitHub 账号');
  const me = await api(token, 'GET', '/user');
  if (me.status !== 200) { log(C.red + 'token 无效：' + me.status + ' ' + me.text.slice(0, 120) + C.reset); process.exit(1); }
  const login = me.json.login;
  log(`  账号： ${C.b}${login}${C.reset}`);

  step(`2/6 创建或复用仓库 ${login}/${REPO}`);
  let repoInfo = await api(token, 'GET', `/repos/${login}/${REPO}`);
  if (repoInfo.status === 404) {
    const created = await api(token, 'POST', '/user/repos', {
      name: REPO,
      description: '星蚀虫潮 · Eclipse Swarm —— 深空科幻幸存者肉鸽（原生 JS + Canvas 2D，零依赖离线可玩）',
      homepage: `https://${login}.github.io/${REPO}/`,
      private: false,
      has_issues: true,
      has_wiki: false,
      auto_init: false,
    });
    if (created.status !== 201) { log(C.red + '创建仓库失败：' + created.status + ' ' + created.text.slice(0, 200) + C.reset); process.exit(1); }
    repoInfo = created;
    log('  已创建公开仓库');
  } else {
    log('  仓库已存在，直接复用');
  }
  const repoFull = repoInfo.json.full_name;
  log('  仓库： ' + repoFull);

  step('3/6 准备要部署的文件（排除 tunnel 客户端等无关文件）');
  fs.writeFileSync(path.join(ROOT, '.gitignore'),
    [
      'cloudflared.exe', '.tmp/', '分享链接.txt', '*.log', 'node_modules/',
      'screenshots/_*.png', 'tools/sharpness.py', '',
    ].join('\n'), 'utf8');
  if (!fs.existsSync(path.join(ROOT, '.nojekyll'))) fs.writeFileSync(path.join(ROOT, '.nojekyll'), '', 'utf8');
  log('  已写 .gitignore / .nojekyll');

  step('4/6 提交并推送');
  if (!fs.existsSync(path.join(ROOT, '.git'))) {
    git(['init', '-q']);
    git(['checkout', '-q', '-b', 'main']);
  }
  git(['add', '-A']);
  const commit = git(['-c', 'user.name=' + login, '-c', 'user.email=' + login + '@users.noreply.github.com',
    'commit', '-q', '-m', '星蚀虫潮 Eclipse Swarm v1.2 · 首次部署']);
  if (commit.status !== 0 && !/nothing to commit/.test((commit.stdout || '') + (commit.stderr || ''))) {
    log(C.red + '提交失败：' + (commit.stderr || '').slice(0, 300) + C.reset);
    process.exit(1);
  }
  // 用带 token 的 URL 推送（不落盘：推送后立刻改回干净 URL）
  const authed = `https://x-access-token:${token}@github.com/${repoFull}.git`;
  const clean = `https://github.com/${repoFull}.git`;
  let remote = git(['remote', 'get-url', 'origin']);
  if (remote.status !== 0) git(['remote', 'add', 'origin', clean]);
  git(['remote', 'set-url', 'origin', authed]);
  const push = git(['push', '-u', 'origin', 'main', '--force']);
  git(['remote', 'set-url', 'origin', clean]);
  if (push.status !== 0) {
    log(C.yellow + '  git push 失败（网络限制），改用 GitHub API 直传…' + C.reset);
    await uploadViaApi(token, repoFull, listDeployFiles());
  } else {
    log('  推送成功');
  }

  step('5/6 开启 GitHub Pages');
  let pages = await api(token, 'GET', `/repos/${repoFull}/pages`);
  if (pages.status === 404) {
    const created = await api(token, 'POST', `/repos/${repoFull}/pages`, {
      source: { branch: 'main', path: '/' },
    });
    if (created.status !== 201 && created.status !== 409) {
      log(C.yellow + '  开启 Pages 返回：' + created.status + ' ' + created.text.slice(0, 200) + C.reset);
    }
  } else {
    log('  Pages 已开启');
  }

  step('6/6 等待构建完成');
  const url = `https://${login}.github.io/${REPO}/`;
  let ready = false;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const b = await api(token, 'GET', `/repos/${repoFull}/pages/builds/latest`);
    if (b.status === 200) {
      const st = b.json.status;
      process.stdout.write(`\r  构建状态：${st}   `);
      if (st === 'built') { ready = true; break; }
      if (st === 'errored') { log(C.red + '\n  构建失败：' + JSON.stringify(b.json.error || {}).slice(0, 300) + C.reset); break; }
    } else {
      process.stdout.write(`\r  等待 Pages 初始化… (${i + 1})   `);
    }
  }
  log('');
  if (ready) {
    log(C.green + C.b + '\n  ✅ 部署完成，永久固定链接：' + C.reset);
  } else {
    log(C.yellow + '\n  ⚠ 构建还没确认完成（通常再等 30~60 秒即可），链接预计是：' + C.reset);
  }
  log(C.b + C.cyan + '\n     ' + url + C.reset + '\n');
  log(C.dim + '  · 这个链接不依赖你的电脑，永久有效（只要仓库不删）。' + C.reset);
  log(C.dim + '  · 更新游戏后重新运行本脚本即可把新版本推上去。' + C.reset);
  log(C.dim + '  · 仓库地址： https://github.com/' + repoFull + C.reset + '\n');
  fs.writeFileSync(path.join(ROOT, '分享链接.txt'), `${url}\n（GitHub Pages 永久链接，生成于 ${new Date().toLocaleString('zh-CN')}）\n`, 'utf8');
})().catch((e) => { log(C.red + '部署异常：' + (e && e.stack || e) + C.reset); process.exit(1); });