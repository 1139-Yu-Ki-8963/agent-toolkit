#!/usr/bin/env node
// 目的: 依頼から読み取ったルールの場所、結果のフォルダ、プロジェクトのフォルダから、確定した入力(ルールの場所の一覧の絶対パスか URL、プロジェクトのフォルダ、開始日時、結果のフォルダ)を作り、結果のフォルダが既にあるときは止まる。先頭の ~ はホームのフォルダに、相対パスは作業のフォルダからの絶対パスに直す。プロジェクトのフォルダがないときは、作業のフォルダから上のフォルダへ .git を探して見つかったフォルダ(見つからないときは作業のフォルダ)とし、結果のフォルダがないときは <プロジェクトのフォルダ>/design-decision-results/<開始日時>/ とする
// 引数: --cwd "<スキルを呼んだ作業のフォルダ>" --rule "<ルールの場所>"...(ファイルかフォルダのパスか URL。1 つ以上) [--project "<プロジェクトのフォルダ>"] [--result "<結果のフォルダ>"]
// 読むもの: 作業のフォルダから上のフォルダの .git の有無と、結果のフォルダの有無
// 書くもの: 標準出力に JSON の 1 行(ルールの場所の一覧、プロジェクトのフォルダ、開始日時(YYYY-MM-DD-HHMM)、結果のフォルダ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は確定した入力を出した。1 は結果のフォルダが既にある。2 は呼び出しの誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const a = { cwd: null, rules: [], project: null, result: null };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const v = argv[i + 1];
  if (argv[i] === '--cwd') a.cwd = v;
  else if (argv[i] === '--rule') a.rules.push(v);
  else if (argv[i] === '--project') a.project = v;
  else if (argv[i] === '--result') a.result = v;
  else stop(2, `呼び出しの誤り: 知らない引数 ${argv[i]}。`, 'node "<SKILL.md があるフォルダ>/scripts/decide-input.mjs" --cwd "<作業のフォルダ>" --rule "<ルールの場所>"... の形で、もう一度実行する。');
  if (v === undefined || v === '') stop(2, `呼び出しの誤り: ${argv[i]} の値がない。`, `${argv[i]} のあとに値を渡して、もう一度実行する。`);
  i++;
}
if (!a.cwd || a.rules.length === 0) stop(2, '呼び出しの誤り: --cwd と、1 つ以上の --rule が要る。', 'ルールの場所を依頼の文から読み取るか聞き取ってから、もう一度実行する。');

// URL は、パスに直さずにそのまま使う。
const isUrl = (s) => /^https?:\/\//i.test(s);
// 先頭の ~ だけをホームのフォルダに置き換える(途中の ~ はフォルダの名前の一部として残す)。
const abs = (p) => {
  // 「~/」で始まるパスを、ホームのフォルダに直す
  const t = p === '~' ? os.homedir() : /^~[\\/]/.test(p) ? path.join(os.homedir(), p.slice(2)) : p;
  return path.resolve(a.cwd, t).split(path.sep).join('/');
};
const findGitTop = (start) => {
  for (let d = start; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) return start;
  }
};
const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const started = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}`;
const project = a.project ? abs(a.project) : findGitTop(path.resolve(a.cwd)).split(path.sep).join('/');
// パスの終わりに「/」を 1 つだけ付ける
const result = (a.result ? abs(a.result) : `${project}/design-decision-results/${started}`).replace(/\/?$/, '/');
if (fs.existsSync(result)) stop(1, `結果のフォルダ ${result} が既にある。`, '別の結果のフォルダを書くか、1 分おいてから、もう一度依頼する。');
console.log(JSON.stringify({ ルールの場所の一覧: a.rules.map((r) => (isUrl(r) ? r : abs(r))), プロジェクトのフォルダ: project, 開始日時: started, 結果のフォルダ: result }));
