#!/usr/bin/env node
// 目的: プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダで git rev-parse --show-toplevel を実行した出力。それも 0 以外で終わるときは作業フォルダ)と、結果のフォルダ(<プロジェクトのフォルダ>/design-system-results/<YYYY-MM-DD-HHMM>/)と、作った日時を決める
// 引数: "<作業フォルダ>" "<依頼の文面>" ["<日時 YYYY-MM-DDTHH:MM。テストのときだけ>"]
// 読むもの: <依頼の文面> にあるパスが指すフォルダがあるか、作業フォルダの git の状態
// 書くもの: なし(標準出力に {"プロジェクトのフォルダ", "結果のフォルダ", "作った日時"} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 はプロジェクトのフォルダがフォルダでない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const slash = (p) => p.split(path.sep).join('/');
const pad = (n) => String(n).padStart(2, '0');

// 依頼の文面から、実在するフォルダの絶対パスのうち最初のものを返す。ないときは null。
export function folderInRequest(request) {
  // 依頼の文のパスは、空白か、日本語の括弧か、句読点で終わる。
  for (const m of request.matchAll(/\/[^\s"'`「」()()、。,]+/g)) {
    // 文の終わりの記号を、パスの一部として読まない。
    const p = m[0].replace(/[.:;]+$/, '');
    if (fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) return p;
  }
  return null;
}

export function decide(work, request, nowText) {
  let project = folderInRequest(request);
  if (project === null) {
    const g = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: work, encoding: 'utf8' });
    project = g.status === 0 && g.stdout.trim() !== '' ? g.stdout.trim() : work;
  }
  const abs = path.resolve(project);
  if (!fs.statSync(abs, { throwIfNoEntry: false })?.isDirectory()) return null;
  const d = nowText ? new Date(nowText) : new Date();
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}`;
  return { プロジェクトのフォルダ: slash(abs), 結果のフォルダ: `${slash(abs)}/design-system-results/${day}-${time}`, 作った日時: `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 2 || argv.length > 3) return stop(2, 'decide-input.mjs の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/scripts/decide-input.mjs" "<作業フォルダ>" "<依頼の文面>" の形で、もう一度実行する。');
  const r = decide(path.resolve(argv[0]), argv[1], argv[2]);
  if (!r) return stop(1, 'プロジェクトのフォルダを決められない。', '決定の記録を持つプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。');
  process.stdout.write(JSON.stringify(r) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
