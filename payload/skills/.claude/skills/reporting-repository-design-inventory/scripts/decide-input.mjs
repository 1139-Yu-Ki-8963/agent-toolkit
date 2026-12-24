#!/usr/bin/env node
// 目的: step 2-1 で、プロジェクトのフォルダ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業フォルダから上へたどって、最初に .git があるフォルダ。それもないときは作業フォルダ)と、結果のフォルダ(<プロジェクトのフォルダ>/design-inventory-results/<YYYY-MM-DD-HHMM>/)と、開始日時を決める
// 引数: "<作業フォルダ>" "<依頼の文面>" ["<日時 YYYY-MM-DDTHH:MM。テストのときだけ>"]
// 読むもの: <依頼の文面> にあるパスが指すフォルダがあるか、作業フォルダとその上のフォルダに .git があるか
// 書くもの: なし(標準出力に {"プロジェクトのフォルダ", "結果のフォルダ", "開始日時"} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた。1 はプロジェクトのフォルダがフォルダでない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
const slash = (p) => p.split(path.sep).join('/');
const pad = (n) => String(n).padStart(2, '0');

// 長すぎる名前のように、調べると例外になるパスは、フォルダでないとする。
const isFolder = (p) => { try { return fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false; } catch { return false; } };

// 依頼の文面から、実在するフォルダの絶対パスのうち最初のものを返す。ないときは null。
export function folderInRequest(request) {
  // 依頼の文の中のパスだけを取り出すため、/ から、空白か引用符か括弧か句読点の前までを探す。
  for (const m of request.matchAll(/\/[^\s"'`「」()()、。,]+/g)) {
    // 文の終わりの記号がパスに付くと、実在するフォルダに合わなくなるので、末尾の . : ; を除く。
    const p = m[0].replace(/[.:;]+$/, '');
    if (isFolder(p)) return p;
  }
  return null;
}

// 作業フォルダから上へたどり、最初に .git(フォルダか、worktree のファイル)があるフォルダを返す。ないときは null。
export function repositoryRoot(work) {
  for (let d = work; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) return null;
  }
}

export function decide(work, request, nowText) {
  let project = folderInRequest(request);
  if (project === null) {
    project = repositoryRoot(work) ?? work;
  }
  const abs = path.resolve(project);
  if (!isFolder(abs)) return null;
  const d = nowText ? new Date(nowText) : new Date();
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}`;
  return { プロジェクトのフォルダ: slash(abs), 結果のフォルダ: `${slash(abs)}/design-inventory-results/${day}-${time}`, 開始日時: `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 2 || argv.length > 3) return stop(2, 'decide-input.mjs の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/scripts/decide-input.mjs" "<作業フォルダ>" "<依頼の文面>" の形で、もう一度実行する。');
  const r = decide(path.resolve(argv[0]), argv[1], argv[2]);
  if (!r) return stop(1, 'プロジェクトのフォルダを決められない。', '画面のファイルがあるプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。');
  process.stdout.write(JSON.stringify(r) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
