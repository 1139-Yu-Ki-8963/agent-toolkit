#!/usr/bin/env node
// 目的: 依頼の文面から、画面のパス(/ で始まるパスか、URL のパス。実在するフォルダのパスは除く)の一覧と、アプリのリポジトリ(依頼の文面にある、実在するフォルダの絶対パスのうち最初のもの。なければ作業のフォルダの git の根、それもなければ作業のフォルダ)と、結果のフォルダ(調べるスキルの結果のフォルダ design-inventory-results/ の下の、日時のフォルダ)と、開始日時を決める
// 引数: "<作業のフォルダ>" "<依頼の文面>" ["<日時 YYYY-MM-DDTHH:MM。テストのときだけ>"]
// 読むもの: 依頼の文面にあるパスが指すフォルダがあるか、作業のフォルダの git の状態、<アプリのリポジトリ>/design-inventory-results/ の日時のフォルダの名前
// 書くもの: なし(標準出力に {"アプリのリポジトリ", "画面のパス", "結果のフォルダ", "開始日時"} の 1 行の JSON。パスの区切りは /。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は決めた(画面のパスが 0 件のときも 0)。1 はアプリのリポジトリがフォルダでない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const slash = (p) => p.split(path.sep).join('/');
const pad = (n) => String(n).padStart(2, '0');
// 文の区切りの記号を、パスの終わりから除く(日本語の読点と句点、括弧、コロン、ピリオド)
const clean = (p) => p.replace(/[.:;、。,)」』]+$/, '');

// 依頼の文面にある、/ で始まる語を、実在するフォルダ(アプリのリポジトリ)と、画面のパスに分ける
export function pathsInRequest(request) {
  let folder = null;
  const screens = [];
  const text = String(request);
  // URL は、パスの部分だけを画面のパスにする
  const urls = [...text.matchAll(/https?:\/\/[^\s/"'`「」()()、。]+(\/[^\s"'`「」()()、。,]*)?/g)];
  for (const m of urls) if (m[1]) screens.push(clean(m[1].split(/[?#]/)[0]));
  // URL の中のパスをもう一度拾わないように、先に除く
  const rest = text.replace(/https?:\/\/[^\s"'`「」()()、。]+/g, ' ');
  // 語の途中の /(例: a/b、~/x、./x)は、画面のパスの始まりでないので、直前が英数字か _ . : ~ - の / を除く
  for (const m of rest.matchAll(/(?<![\w.:~-])\/[^\s"'`「」()()、。,]+/g)) {
    const p = clean(m[0]);
    // 画面を見分けるのは「?」と「#」より前のパスなので、後ろを除く
    if (fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()) { if (folder === null) folder = p; } else screens.push(p.split(/[?#]/)[0]);
  }
  return { folder, screens: [...new Set(screens)] };
}

export function decide(work, request, nowText) {
  const found = pathsInRequest(request);
  let project = found.folder;
  if (project === null) {
    const g = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: work, encoding: 'utf8' });
    project = g.status === 0 && g.stdout.trim() !== '' ? g.stdout.trim() : work;
  }
  const abs = path.resolve(project);
  if (!fs.statSync(abs, { throwIfNoEntry: false })?.isDirectory()) return null;
  const d = nowText ? new Date(nowText) : new Date();
  // 同じ名前の日時のフォルダが既にあるときは、1 分ずつ進めて、ないものにする
  let name;
  for (let i = 0; ; i++) {
    const t = new Date(d.getTime() + i * 60000);
    name = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}-${pad(t.getHours())}${pad(t.getMinutes())}`;
    if (!fs.existsSync(path.join(abs, 'design-inventory-results', name))) { d.setTime(t.getTime()); break; }
  }
  return { アプリのリポジトリ: slash(abs), 画面のパス: found.screens, 結果のフォルダ: `${slash(abs)}/design-inventory-results/${name}`, 開始日時: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00` };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 2 || argv.length > 3) return stop(2, 'decide-input.mjs の引数が足りないか多い。', 'node "<SKILL.md があるフォルダ>/scripts/decide-input.mjs" "<作業のフォルダ>" "<依頼の文面>" の形で、もう一度実行する。');
  const r = decide(path.resolve(argv[0]), argv[1], argv[2]);
  if (!r) return stop(1, 'アプリのリポジトリを決められない。', 'アプリのリポジトリの絶対パスを依頼の文に書いて、もう一度依頼する。');
  process.stdout.write(`${JSON.stringify(r)}\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
