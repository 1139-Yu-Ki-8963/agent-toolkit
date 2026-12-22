#!/usr/bin/env node
// 目的: 詳細設計の資料の見出しのうち、承認の経路と、外部との連携を書いた見出しだけを、読む順(承認の経路、外部との連携の順。同じ区分の中はパスの順と行の順)に並べて出す。
// 引数: "<詳細設計の資料のパス>"...(ファイルかフォルダ。フォルダは下の全階層のファイルを、名前が「.」で始まるものと node_modules を除いて読む)
// 読むもの: 引数のファイル。見出しか本文に、承認の経路か外部との連携の語があるかを見る。.md でも .txt でもないファイル(定義のファイル)と、見出しのないファイルは、ファイル全体を 1 件にする
// 書くもの: なし(標準出力に、1 行 1 件の「区分<TAB>ファイル<TAB>行の範囲<TAB>見出し」を出す。当たる見出しがないときは「該当する見出し: なし」を出す)
// 終了コード: 0 は出せた。1 は読めないパスがあるか、読むファイルが 0 件。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { headingsOf } from './headings.mjs';

const GROUPS = [
  ['承認の経路', /承認|差し?戻|引き?戻|取り?止め|否認|決裁/],
  ['外部との連携', /連携|外部システム|外部\s*I\s*\/\s*F|I\/F|インターフェース|インタフェース|バッチ|定期実行/],
];
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const args = process.argv.slice(2);
if (args.length === 0 || args.some((p) => !p)) die(2, '引数が、node list-design-headings.mjs <詳細設計の資料のパス>... の形でない', '詳細設計の資料のパスを 1 つ以上渡して、もう一度実行する');

const files = [];
const walk = (p) => {
  if (!fs.statSync(p).isDirectory()) { files.push(p); return; }
  for (const name of fs.readdirSync(p).sort()) if (name !== 'node_modules' && !name.startsWith('.')) walk(path.join(p, name));
};
const found = [];
try {
  for (const p of args) walk(p);
  for (const file of [...new Set(files)]) {
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes('\u0000')) continue; // 画像のような、文字でないファイルは読まない
    const lines = text.split('\n');
    const count = Math.max(1, lines.length - (text.endsWith('\n') ? 1 : 0));
    let heads = /\.(md|txt)$/i.test(file) ? headingsOf(text) : [];
    if (heads.length === 0) heads = [{ 開始行: 1, 終了行: count, 名前: '(ファイル全体)' }];
    for (const h of heads) {
      const body = [h['名前'] === '(ファイル全体)' ? path.basename(file) : h['名前'], ...lines.slice(h['開始行'] - 1, h['終了行'])].join('\n');
      const group = GROUPS.findIndex(([, re]) => re.test(body));
      if (group >= 0) found.push({ group, file, head: h });
    }
  }
} catch (e) {
  die(1, `${e.path || ''} を読めない(${e.code || e.message})`, '詳細設計の資料のパスと権限を確かめてから、もう一度実行する');
}
if (files.length === 0) die(1, '詳細設計の資料に、読むファイルが 0 件', 'パスを確かめてから、もう一度実行する');
// 並べ替えは区分だけで行う(同じ区分の中は、読んだ順(パスの順と行の順)のまま)
found.sort((a, b) => a.group - b.group);
const out = found.map((x) => `${GROUPS[x.group][0]}\t${x.file}\t${x.head['開始行']}-${x.head['終了行']}\t${x.head['名前']}`);
process.stdout.write((out.length > 0 ? out.join('\n') : '該当する見出し: なし') + '\n');
