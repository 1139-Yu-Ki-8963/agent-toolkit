#!/usr/bin/env node
// 目的: e2e/ の中に一時のテストを 1 本書き、e2e/lib/run-e2e.mjs で流して、利用者でログインした画面を幅ごとと開く部品ごとに測り、基準の線とずれの候補を決め、補助線を入れた容器ごとの写真を撮る部品
// 引数: なし(import して missingFiles、listUsers、measureScreen、wrongScreen を使う)
// 読むもの: <e2e/ のフォルダ>/e2e.config.ts、lib/run-e2e.mjs、lib/users.mjs(利用者の名前と権限のグループだけを使う。ID とパスワードは読み出さない)、assets/画面を測る.e2e.ts
// 書くもの: <e2e/ のフォルダ>/cases/ui-alignment-<乱数>/measure.e2e.ts、<一時フォルダ>/.job-<乱数>.json、.raw-<乱数>.json(どれも終わる前に消す。cases/ は、作って空のときだけ消す)、<一時フォルダ>/写真/、<e2e/ のフォルダ>/work/(e2e の実行の出力。消さない)
// 終了コード: なし(import して使う部品)
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collect, drawLines, readState } from './page-collect.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEST_FILE = path.join(HERE, '..', 'assets', '画面を測る.e2e.ts');
export const NEEDED = ['e2e.config.ts', 'lib/run-e2e.mjs', 'lib/users.mjs'];
// OS がブラウザの起動かポートの待ち受けを拒んだことを示す語。アプリの誤りと分けて、サンドボックスの外での実行を聞くために使う
const DENIED = /Operation not permitted|Permission denied|\bEPERM\b|\bEACCES\b/;
// 権限の誤りの画面を、状態コード 200 で返すアプリがあるので、画面に出る決まり文句で見分ける
const PERMISSION_ERROR = /権限がありません|権限がない|アクセスできません|アクセスが許可されていません|閲覧できません|403 Forbidden|Access Denied|Not Authorized|Unauthorized/i;
// 言語ごとのアドレス(/ja、/en-US)に移るアプリの移りを、別の画面と取り違えないように見分ける
const LANGUAGE = /^\/[a-z]{2}(-[A-Za-z]{2})?$/;

export const missingFiles = (e2e) => NEEDED.filter((f) => !fs.existsSync(path.join(e2e, f)));

// 権限のグループ(なければ名前)ごとに、最初の 1 人の名前を返す。all のときは、全員の名前を返す
export async function listUsers(e2e, { all = false } = {}) {
  const mod = await import(pathToFileURL(path.join(e2e, 'lib', 'users.mjs')).href);
  if (all) return (mod.loginUsers ?? mod.users ?? []).map((u) => u.name);
  const groups = new Map();
  for (const u of mod.loginUsers ?? mod.users ?? []) if (!groups.has(u.role || u.name)) groups.set(u.role || u.name, u.name);
  return [...groups.values()];
}

// 頼まれた画面でないときは理由を返し、頼まれた画面のときは null を返す
export function wrongScreen(screen, state) {
  // 末尾の / の有無だけの違いを、別の画面と取り違えないように除く
  const trim = (p) => p.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const asked = trim(screen);
  const got = trim(state.パス);
  const same = got === asked || (asked === '' && LANGUAGE.test(got)) || (asked !== '' && (got.startsWith(`${asked}/`) || (got.endsWith(asked) && LANGUAGE.test(got.slice(0, -asked.length)))));
  // ログインが切れたことを、ほかの画面への移動と分けて知らせるため、移った先のパスと見出しの語で見分ける
  if (!same) return state.パスワード欄 || /login|signin|ログイン/i.test(`${got}\n${state.見出し}`) ? `ログインの画面が出た(${state.パス})` : `別の画面(${state.パス})に移った`;
  // 長い本文では、決まり文句が説明の中に出ることがあるので、誤りの表示だけの画面に収まる 200 字以下のときだけ、本文でも見分ける
  if (PERMISSION_ERROR.test(state.見出し) || (state.本文.length <= 200 && PERMISSION_ERROR.test(state.本文))) return '権限の誤りの画面が出た';
  return null;
}

// 時間の上限では、e2e とアプリとブラウザの、子のプロセスもまとめて止める
function runTest(e2e, testPath, jobPath, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(e2e, 'lib', 'run-e2e.mjs'), 'run', testPath], { cwd: e2e, env: { ...process.env, UI_ALIGNMENT_JOB: jobPath }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let text = '';
    const keep = (d) => { text = (text + d).slice(-200000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { if (process.platform === 'win32') child.kill('SIGKILL'); else process.kill(-child.pid, 'SIGKILL'); } catch { /* すでに終わっている */ }
    }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); resolve({ end: `起動できない(${e.message})`, text }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ end: timedOut ? '時間の上限を超えた' : `終了コード ${code}`, text }); });
  });
}

// 1 人の利用者で、画面 1 つを測る。job は { 画面, 利用者, 幅の一覧, 記入, 前の線, 写真の頭 }
export async function measureScreen({ e2e, tmp, job, timeoutMs = 150000 }) {
  const id = randomBytes(6).toString('hex');
  const cases = path.join(e2e, 'cases');
  const madeCases = !fs.existsSync(cases);
  const dir = path.join(cases, `ui-alignment-${id}`);
  const jobPath = path.join(tmp, `.job-${id}.json`);
  const rawPath = path.join(tmp, `.raw-${id}.json`);
  const photos = path.join(tmp, '写真');
  try {
    fs.mkdirSync(photos, { recursive: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(TEST_FILE, path.join(dir, 'measure.e2e.ts'));
    fs.writeFileSync(jobPath, JSON.stringify({ ...job, 書く先: rawPath, 写真のフォルダ: photos, 線を決める部品: pathToFileURL(path.join(HERE, 'find-lines.mjs')).href, 画面を見分ける部品: pathToFileURL(path.join(HERE, 'open-in-e2e.mjs')).href, 集める関数: collect.toString(), 状態の関数: readState.toString(), 線を引く関数: drawLines.toString() }));
    const run = await runTest(e2e, `cases/ui-alignment-${id}/measure.e2e.ts`, jobPath, timeoutMs);
    if (fs.existsSync(rawPath)) return JSON.parse(fs.readFileSync(rawPath, 'utf8'));
    if (DENIED.test(run.text)) return { 止められた: run.text.split('\n').find((l) => DENIED.test(l)).trim().slice(0, 200) };
    // e2e の出力は利用者の ID を含むことがあるので、終わり方だけを理由にする
    return { 開けた: false, 理由: `e2e の実行が、結果を書かずに終わった(${run.end})` };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(jobPath, { force: true });
    fs.rmSync(rawPath, { force: true });
    if (madeCases && fs.existsSync(cases) && fs.readdirSync(cases).length === 0) fs.rmdirSync(cases);
  }
}
