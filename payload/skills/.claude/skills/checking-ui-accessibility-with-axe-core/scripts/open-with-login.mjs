#!/usr/bin/env node
// 目的: e2e/ の利用者でログインした状態を一時のテストで取り出し、開いたページが頼まれた画面かを決め、ログインの前後の画面を比べる指紋を作る部品
// 引数: なし(import して canLogin、listUsers、loginState、wrongScreen、fingerprint を使う)
// 読むもの: assets/ログインの状態を取り出す.e2e.ts、<e2e/ のフォルダ>/e2e.config.ts、lib/run-e2e.mjs、lib/users.mjs(利用者の名前と権限のグループだけを使う。ID とパスワードは読み出さない)
// 書くもの: <e2e/ のフォルダ>/cases/axe-login-<乱数>/state.e2e.ts、<一時フォルダ>/.axe-login-<乱数>.state(どれも loginState が終わる前に消す。cases/ は、作って空のときだけ消す)、<e2e/ のフォルダ>/work/.e2e/(e2e の実行の出力。ログインの状態と trace。消さない)
// 終了コード: なし(import して使う部品)
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 権限の誤りの画面を、状態コード 200 で返すアプリがあるので、画面に出る決まり文句で見分ける
const PERMISSION_ERROR = /権限がありません|権限がない|アクセス権限?がありません|アクセスする権限がありません|アクセスできません|アクセスが許可されていません|閲覧できません|403 Forbidden|Access Denied|Not Authorized|Unauthorized/i;
// 言語ごとのアドレス(/ja、/en-US)に移るアプリがあり、その移りを別の画面と取り違えないように、言語の部分を見分ける
const LANGUAGE = /^\/[a-z]{2}(-[A-Za-z]{2})?$/;

export function canLogin(e2e) {
  return ['e2e.config.ts', path.join('lib', 'run-e2e.mjs'), path.join('lib', 'users.mjs')].every((f) => fs.existsSync(path.join(e2e, f)));
}

// 権限のグループ(なければ名前)ごとに、最初の 1 人の名前を返す
export async function listUsers(e2e) {
  const mod = await import(pathToFileURL(path.join(e2e, 'lib', 'users.mjs')).href);
  const groups = new Map();
  for (const u of mod.loginUsers ?? mod.users ?? []) {
    const key = u.role || u.name;
    if (!groups.has(key)) groups.set(key, u.name);
  }
  return [...groups.values()];
}

const TEST_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'ログインの状態を取り出す.e2e.ts');

// e2e の出力は利用者の ID を含むことがあるので、受け取らずに捨てる。時間の上限では、子のプロセスもまとめて止める
function runTest(e2eDir, testPath, { user, screen, out }, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(e2eDir, 'lib', 'run-e2e.mjs'), 'run', testPath], {
      cwd: e2eDir,
      env: { ...process.env, AXE_LOGIN_USER: user, AXE_LOGIN_SCREEN: screen, AXE_LOGIN_OUT: out },
      stdio: 'ignore',
      detached: process.platform !== 'win32',
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32') child.kill('SIGKILL');
        else process.kill(-child.pid, 'SIGKILL');
      } catch { /* すでに終わっている */ }
    }, timeoutMs);
    child.on('error', () => { clearTimeout(timer); resolve('起動できない'); });
    child.on('close', (code) => { clearTimeout(timer); resolve(timedOut ? '時間の上限を超えた' : `終了コード ${code}`); });
  });
}

export async function loginState({ e2eDir, user, screen, tmp, timeoutMs = 120000 }) {
  const id = randomBytes(6).toString('hex');
  const cases = path.join(e2eDir, 'cases');
  const dir = path.join(cases, `axe-login-${id}`);
  const out = path.join(tmp, `.axe-login-${id}.state`);
  const madeCases = !fs.existsSync(cases);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(TEST_FILE, path.join(dir, 'state.e2e.ts'));
    const end = await runTest(e2eDir, `cases/axe-login-${id}/state.e2e.ts`, { user, screen, out }, timeoutMs);
    if (!fs.existsSync(out)) throw new Error(`e2e の実行でログインの状態を取り出せない(${end})`);
    return JSON.parse(fs.readFileSync(out, 'utf8'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(out, { force: true });
    if (madeCases && fs.existsSync(cases) && fs.readdirSync(cases).length === 0) fs.rmdirSync(cases);
  }
}

// 頼まれた画面でないときは理由を返し、頼まれた画面のときは null を返す
export function wrongScreen(screen, url, { finalUrl, password, heading, body }) {
  if (!screen.パス) return null;
  // 末尾の / の有無だけの違いを、別の画面と取り違えないように除く
  const trim = (p) => p.replace(/\/+$/, '');
  const opened = trim(new URL(url).pathname);
  const arrivedRaw = new URL(finalUrl).pathname;
  const arrived = trim(arrivedRaw);
  const same = arrived === opened
    || (opened === '' && LANGUAGE.test(arrived))
    || (opened !== '' && arrived.startsWith(`${opened}/`))
    || (opened !== '' && arrived.endsWith(opened) && LANGUAGE.test(arrived.slice(0, -opened.length)));
  if (!same) return password ? `ログインの画面が出た(${arrivedRaw})` : `別の画面(${arrivedRaw})に移った`;
  // 長い本文では、決まり文句が説明や記事の中に出ることがあるので、誤りの表示だけの画面に収まる 200 字以下のときだけ、本文でも見分ける
  if (PERMISSION_ERROR.test(heading) || (body.length <= 200 && PERMISSION_ERROR.test(body))) return '権限の誤りの画面が出た';
  return null;
}

// ページの中で実行するので、外の変数を使わない
export function fingerprint() {
  return JSON.stringify([
    location.pathname,
    document.title,
    [...document.querySelectorAll('h1, h2')].map((e) => e.textContent.trim()),
    [...document.querySelectorAll('input:not([type="hidden" i]), select, textarea')]
      .map((e) => `${e.tagName.toLowerCase()}:${e.getAttribute('type') ?? ''}:${e.getAttribute('name') ?? ''}`),
  ]);
}
