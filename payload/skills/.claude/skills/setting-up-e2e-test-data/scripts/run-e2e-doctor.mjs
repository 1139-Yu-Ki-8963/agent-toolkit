#!/usr/bin/env node
// 目的: <e2e のフォルダ> で npm run e2e -- doctor --json を実行し、ブラウザの確かめが fail か warn のときは、環境変数 PLAYWRIGHT_BROWSERS_PATH と PATH の上の e2e のコマンドの実体が渡す置き場で doctor を実行し直して、ブラウザの入れ方(「要らない」「環境の置き場を使う: <置き場>」「npm で入れる: <導入のコマンド>」)を決める。--install のときは、doctor が示す導入のコマンドでブラウザを入れ、doctor を実行し直す
// 引数: "<e2e のフォルダ>" [--browsers-path "<置き場>"] [--install]
// 読むもの: doctor の出力の JSON、環境変数 PLAYWRIGHT_BROWSERS_PATH、PATH の上の e2e のコマンドの実体のファイル
// 書くもの: --install のときは、導入のコマンドが入れるブラウザ。標準出力に JSON({"ブラウザの入れ方": <字>, "doctor の終了コード": <数>, "使った置き場": <置き場か null>})
// 終了コード: 0 はブラウザの入れ方が「要らない」か「環境の置き場を使う: 」(--install のときは、入れたあとの doctor が通った)。5 はブラウザの入れ方が「npm で入れる: 」。2 は中止(呼び出しの誤り、doctor を実行できない、導入のコマンドか doctor が 0 で終わらない。標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const args = process.argv.slice(2);
const e2e = args[0];
const pathAt = args.indexOf('--browsers-path');
const givenPath = pathAt >= 0 ? args[pathAt + 1] : null;
const install = args.includes('--install');
if (!e2e || e2e.startsWith('--') || (pathAt >= 0 && !givenPath)) abort('run-e2e-doctor.mjs の引数が足りない', '"<e2e のフォルダ>" [--browsers-path "<置き場>"] [--install] の形で、もう一度実行する。');
if (!fs.existsSync(e2e)) abort(`${e2e} がない`, 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。');

// 出力の最後の行を取り出し、失敗の理由に使うため
const lastLine = (r) => `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).pop() || '出力なし';
// 置き場を渡すときだけ PLAYWRIGHT_BROWSERS_PATH を追加し、ほかの環境変数はそのまま渡す。
const envWith = (where) => (where ? { ...process.env, PLAYWRIGHT_BROWSERS_PATH: where } : process.env);
const doctor = (where) => {
  // maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
  const r = spawnSync('npm', ['run', 'e2e', '--', 'doctor', '--json'], { cwd: e2e, encoding: 'utf8', env: envWith(where), maxBuffer: 64 * 1024 * 1024 });
  const out = r.stdout || '';
  // npm run は JSON の前に実行するコマンドの行を出すので、最初の「{」から読む。
  const at = out.indexOf('{');
  let report = null;
  try { report = at >= 0 ? JSON.parse(out.slice(at)) : null; } catch { report = null; }
  return { r, report };
};
const browserBad = (report) => (report.checks || []).some((c) => c.id === 'browser' && (c.status === 'fail' || c.status === 'warn'));
// doctor のブラウザの確かめの文は、導入のコマンドを run "<コマンド>" の形で持つ。
const installCommand = (report) => {
  for (const c of report.checks || []) {
    if (c.id !== 'browser') continue;
    // doctor の文の中から、ブラウザを入れる npx のコマンドを取り出すため
    const m = /run "(npx [^"]+)"/.exec(c.message || '');
    if (m) return m[1];
  }
  return null;
};
const run = (where) => {
  const d = doctor(where);
  if (d.report === null && d.r.status !== 0) abort(`e2e の doctor を実行できない(${lastLine(d.r)})`, 'e2e のコマンドを自分のターミナルで実行できるかと、e2e を入れる step で入れた e2e を確かめてから、もう一度依頼する。');
  return d;
};
// PATH の上の e2e のコマンドの実体(シェルのスクリプト)が PLAYWRIGHT_BROWSERS_PATH に渡す置き場を探す。
const pathShimPlace = () => {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(dir, 'e2e');
    if (!dir || !fs.existsSync(f)) continue;
    let text = '';
    try { text = fs.readFileSync(fs.realpathSync(f), 'utf8'); } catch { continue; }
    // ファイルの中の PLAYWRIGHT_BROWSERS_PATH の指定から、ブラウザの置き場を取り出すため
    const m = /PLAYWRIGHT_BROWSERS_PATH=["']?([^"'\s;]+)/.exec(text);
    if (m) return m[1];
  }
  return null;
};
const print = (way, code, used) => console.log(JSON.stringify({ 'ブラウザの入れ方': way, 'doctor の終了コード': code, '使った置き場': used }));

let d = run(givenPath);
if (install) {
  const cmd = installCommand(d.report || {});
  if (!cmd) abort('doctor の出力に、npm のブラウザの導入のコマンドがない', 'npm run e2e -- doctor --json の出力を確かめ、ブラウザを入れられる環境で、もう一度依頼する。');
  // コマンドの字を空白で区切り、実行するファイルの名前と引数に分けるため
  const [bin, ...rest] = cmd.split(/\s+/);
  const ins = spawnSync(bin, rest, { cwd: e2e, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (ins.status !== 0) abort(`${cmd} の終了コードが ${ins.status} だった`, 'コマンドの出力を確かめ、ブラウザを入れられる環境で、もう一度依頼する。');
  d = doctor(givenPath);
  if (d.r.status !== 0) abort(`npm run e2e -- doctor --json の終了コードが ${d.r.status} だった`, 'コマンドの出力を確かめ、ブラウザを入れられる環境で、もう一度依頼する。');
  print(`npm で入れる: ${cmd}`, d.r.status, null);
  process.exit(0);
}
if (!browserBad(d.report)) {
  print(givenPath ? `環境の置き場を使う: ${givenPath}` : '要らない', d.r.status, givenPath);
  process.exit(0);
}
if (!givenPath) {
  for (const where of [process.env.PLAYWRIGHT_BROWSERS_PATH, pathShimPlace()]) {
    if (!where || !fs.existsSync(where)) continue;
    const again = run(where);
    if (!browserBad(again.report)) {
      print(`環境の置き場を使う: ${where}`, again.r.status, where);
      process.exit(0);
    }
  }
}
const cmd = installCommand(d.report);
if (!cmd) abort('doctor のブラウザの確かめが通らず、出力に npm のブラウザの導入のコマンドがない', 'npm run e2e -- doctor --json の出力を確かめ、ブラウザを入れてから、もう一度依頼する。');
print(`npm で入れる: ${cmd}`, d.r.status, null);
process.exit(5);
