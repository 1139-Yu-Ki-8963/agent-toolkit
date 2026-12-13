#!/usr/bin/env node
// 目的: 出力先のフォルダの直下のフォルダ(実行日時のフォルダ)の直下の 判定の記録.md を集めて読み、表の列「合否」の値が「不合格」か「判定できない」の行を、ファイルのパスと行の文の組の一覧にして出す
// 引数: "<出力先のフォルダ>"
// 読むもの: <出力先のフォルダ>/*/判定の記録.md
// 書くもの: なし(標準出力に JSON。行が 0 件か、出力先のフォルダがまだないときは "なし"。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は読み終えた。1 は読めない 判定の記録.md がある。2 は引数の誤り
import fs from 'node:fs';

const [dirArg] = process.argv.slice(2);
if (!dirArg) {
  console.error('引数が足りない。node scripts/read-past-records.mjs "<出力先のフォルダ>" の形で実行してください。');
  process.exit(2);
}
const dir = dirArg.replace(/\/+$/, '');
let subs = [];
try { subs = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { subs = []; }
const records = subs.map((s) => `${dir}/${s}/判定の記録.md`).filter((f) => fs.existsSync(f));
const rows = [];
const unreadable = [];
// 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る
const cells = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
for (const f of records) {
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch { unreadable.push(f); continue; }
  // 表の 1 行目(見出しの行)で列「合否」の位置を決め、列「合否」を持たない表の行は読まない
  let inTable = false;
  let col = -1;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) { inTable = false; continue; }
    const c = cells(line.trim());
    if (!inTable) { inTable = true; col = c.indexOf('合否'); continue; }
    if (col < 0 || c.every((x) => /^:?-+:?$/.test(x))) continue;
    if (c[col] === '不合格' || c[col] === '判定できない') rows.push({ ファイル: f, 行: line.trim() });
  }
}
if (unreadable.length > 0) {
  console.error(`理由: ${unreadable.join('、')} を読めない。`);
  console.error('ユーザーが次にすること: ファイルの権限を確かめてから、もう一度実行する。');
  process.exit(1);
}
process.stdout.write(JSON.stringify(rows.length > 0 ? rows : 'なし', null, 2) + '\n');
