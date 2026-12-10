#!/usr/bin/env node
// Starts the local copy (npm run local, or chay-ban-local.cmd on Windows). Only Node's own modules, so it runs
// before anything is installed. In order:
//   1. reads .env / .env.local for PORT (default 3000) and HOST (default 127.0.0.1: this machine only);
//   2. a copy downloaded from GitHub updates itself when main has a newer commit (its version is that commit,
//      version.txt); data/, .env.local, node_modules and .next are never touched. LOTTERY_AUTO_UPDATE=0 turns it off;
//   3. installs the libraries when package-lock.json changed, builds when the code changed;
//   4. runs next start, and with --open opens Admin in the browser once it is ready.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const REPO = 's3777091/lottery';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const args = new Set(process.argv.slice(2));
const say = (m) => console.log(`[lottery] ${m}`);
const fail = (m) => { console.error(`[lottery] ${m}`); process.exit(1); };

/* ---------- 1. settings from .env files (the shell's own variables win, as in Next.js) ---------- */
function readEnv(file) {
  const out = {};
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return out; }
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(raw);
    if (!m || raw.trim().startsWith('#')) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}
const env = { ...readEnv('.env'), ...readEnv('.env.local'), ...process.env };
const port = Number(env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`PORT=${env.PORT} không hợp lệ: dùng một số từ 1 đến 65535, ví dụ PORT=3000.`);
const host = env.HOST || '127.0.0.1';
const url = `http://localhost:${port}/admin`;

/* ---------- 2. self-update from GitHub ---------- */
const isGit = fs.existsSync('.git');
function localVersion() {
  try {
    const t = fs.readFileSync('version.txt', 'utf8').trim();
    if (t && !t.includes('$Format')) return t;
  } catch { /* none */ }
  if (isGit) {
    try { return execFileSync('git', ['-c', 'safe.directory=*', 'log', '-1', '--format=%H|%cI|%s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* no git */ }
  }
  return '';
}
const parse = (t) => { const [sha, date, ...s] = (t || '').split('|'); return /^[0-9a-f]{40}$/.test(sha || '') ? { sha, date, subject: s.join('|') } : null; };
const day = (d) => new Date(d).toLocaleDateString('vi-VN');

async function latest() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'lottery-app' }, signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return parse(`${j.sha}|${j.commit?.committer?.date}|${(j.commit?.message || '').split('\n')[0]}`);
  } catch {
    return null;
  }
}

function ask(question, fallback, seconds) {
  if (!process.stdin.isTTY) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const timer = setTimeout(() => { rl.close(); console.log(''); resolve(fallback); }, seconds * 1000);
    rl.question(question, (a) => { clearTimeout(timer); rl.close(); const v = a.trim().toLowerCase(); resolve(v ? !v.startsWith('k') && !v.startsWith('n') : fallback); });
  });
}

// Never replaced by an update: the show's data, the settings, the installed libraries and build, the backup.
const BACKUP = '.update-backup';
const KEEP = new Set(['data', 'node_modules', '.next', '.git', '.env', '.env.local', BACKUP]);
let backup = null; // { moved: names put aside, added: names that are new in the update }
function rollback() {
  if (!backup) return;
  for (const name of [...backup.added, ...backup.moved]) fs.rmSync(name, { recursive: true, force: true });
  for (const name of backup.moved) fs.renameSync(path.join(BACKUP, name), name);
  backup = null;
}

// Each top-level file and folder of the new release replaces the old one whole (a file the new release dropped
// must not stay behind inside src/), the old ones set aside in .update-backup until the new version has built.
async function update() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lottery-update-'));
  try {
    say('Đang tải bản mới…');
    const r = await fetch(`https://codeload.github.com/${REPO}/zip/refs/heads/main`, { signal: AbortSignal.timeout(300000) });
    if (!r.ok) throw new Error(`GitHub trả về ${r.status}`);
    const zip = path.join(tmp, 'main.zip');
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    const out = path.join(tmp, 'x');
    fs.mkdirSync(out);
    // bsdtar (Windows 10+, macOS) opens zip files; otherwise PowerShell or unzip
    const tries = [['tar', ['-xf', zip, '-C', out]],
      process.platform === 'win32'
        ? ['powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${out}' -Force`]]
        : ['unzip', ['-oq', zip, '-d', out]]];
    if (!tries.some(([cmd, a]) => spawnSync(cmd, a, { stdio: 'ignore' }).status === 0 && fs.readdirSync(out).length)) throw new Error('không giải nén được');
    const top = fs.readdirSync(out).map((n) => path.join(out, n)).find((p) => fs.existsSync(path.join(p, 'package.json')));
    if (!top) throw new Error('tệp tải về không đúng');
    fs.rmSync(BACKUP, { recursive: true, force: true });
    fs.mkdirSync(BACKUP);
    backup = { moved: [], added: [] };
    for (const name of fs.readdirSync(top)) {
      if (KEEP.has(name)) continue;
      if (fs.existsSync(name)) { fs.renameSync(name, path.join(BACKUP, name)); backup.moved.push(name); }
      else backup.added.push(name);
      // (pushed before the copy, so a failed copy is undone by rollback too)
      fs.cpSync(path.join(top, name), path.join(root, name), { recursive: true, force: true });
    }
    say('Đã cập nhật mã nguồn.');
    return true;
  } catch (e) {
    rollback(); // a half-done update puts the old files back
    say(`Không cập nhật được (${e.message}). Tiếp tục chạy bản hiện tại.`);
    return false;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (!args.has('--no-update') && env.LOTTERY_AUTO_UPDATE !== '0') {
  const mine = parse(localVersion()), remote = await latest();
  if (mine) say(`Phiên bản ${day(mine.date)} · ${mine.sha.slice(0, 7)}`);
  if (mine && remote && remote.sha !== mine.sha && Date.parse(remote.date) > Date.parse(mine.date)) {
    say(`Có bản mới ${day(remote.date)} · ${remote.sha.slice(0, 7)}: ${remote.subject}`);
    if (isGit) say('Thư mục này là bản git: cập nhật bằng git pull.');
    else if (await ask('Cập nhật ngay? [C/k] (tự chọn C sau 15 giây): ', true, 15)) await update();
  }
}

/* ---------- 3. install and build when needed ---------- */
const npm = (...a) => spawnSync('npm', a, { stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
const hash = (file) => { try { return createHash('sha1').update(fs.readFileSync(file)).digest('hex'); } catch { return ''; } };
const lockMark = path.join('node_modules', '.lottery-lock');
const builtMark = path.join('.next', 'lottery-version');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

function install() {
  if (fs.existsSync(path.join('node_modules', 'next', 'package.json')) && read(lockMark) === hash('package-lock.json')) return 'ok';
  say('Đang cài thư viện (lần đầu hoặc sau khi cập nhật)…');
  if (!npm('ci', '--no-audit', '--no-fund')) return 'install';
  try { fs.writeFileSync(lockMark, hash('package-lock.json')); } catch { /* checked again next time */ }
  return 'ok';
}
function build() {
  const version = localVersion();
  if (fs.existsSync(path.join('.next', 'BUILD_ID')) && (!version || read(builtMark) === version)) return 'ok';
  say('Đang build chương trình…');
  if (!npm('run', 'build')) return 'build';
  if (version) fs.writeFileSync(builtMark, version);
  return 'ok';
}

let result = install();
if (result === 'ok') result = build();
if (result !== 'ok' && backup) {
  // the new version did not install or build here: back to the one that worked
  say('Bản mới bị lỗi trên máy này, đang quay về bản cũ…');
  rollback();
  result = install();
  if (result === 'ok') result = build();
}
if (result === 'install') fail('Cài thư viện bị lỗi. Kiểm tra Internet rồi chạy lại.');
if (result === 'build') fail('Build bị lỗi. Chụp màn hình cửa sổ này gửi cho người quản trị.');
fs.rmSync(BACKUP, { recursive: true, force: true });

/* ---------- 4. run ---------- */
say(`Đang chạy: ${url}  (màn chiếu: http://localhost:${port}/lottery)`);
say('Giữ cửa sổ này mở trong suốt buổi quay số. Đóng cửa sổ hoặc bấm Ctrl + C để tắt.');
const next = spawn(process.execPath, [path.join('node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-H', host, '-p', String(port)],
  { stdio: ['inherit', 'pipe', 'inherit'] });
let opened = !args.has('--open');
next.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  if (!opened && /Ready/i.test(String(chunk))) {
    opened = true;
    const open = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
    spawn(open[0], open[1], { stdio: 'ignore', detached: true }).unref();
  }
});
next.on('exit', (code) => {
  if (code && code !== 0) console.error(`[lottery] Chương trình dừng (mã ${code}). Nếu báo cổng ${port} đang bận, đổi PORT trong .env.local.`);
  process.exit(code ?? 0);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => next.kill(sig));
