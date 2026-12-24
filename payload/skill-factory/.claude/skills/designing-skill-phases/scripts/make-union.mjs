#!/usr/bin/env node
// 目的: レビュアー 2 人の返り値(値の番号と足りない記述の表か「指摘なし」の 1 行)から、値の番号が同じ行を 1 件に数えた指摘の和集合を作り、値の番号の順に並べて標準出力に出す(step 8-2)
// 引数: "<レビュアーの返り値のファイル>"...(1 つ以上。起動した順に並べる)
// 読むもの: 引数のレビュアーの返り値のファイル
// 書くもの: なし(標準出力に、見出しの行と区切りの行と 1 件 1 行の表か、「指摘なし」の 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は指摘なし。1 は指摘が 1 件以上ある。2 は引数の誤りか、返り値のファイルを読めないか、返り値が決めた形でない
import fs from 'node:fs';

const HEADER = '| 値の番号 | 足りない記述 |';
const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};

const files = process.argv.slice(2);
if (files.length === 0) {
  stop('指摘の和集合を作るスクリプトに、レビュアーの返り値のファイルが渡されていない。', 'node "<SKILL.md があるフォルダ>/scripts/make-union.mjs" "<レビュアーの返り値のファイル>"... の形で、もう一度実行する。');
}

// 返り値 1 つを、[値の番号, 足りない記述] の組の配列にする。決めた形でないときは null を返す。
function parse(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  if (lines.length === 1 && lines[0] === '指摘なし') return [];
  const at = lines.indexOf(HEADER);
  // 見出しの行の次は、区切りの行「|---|---|」とする。
  if (at < 0 || !/^\|\s*-+\s*\|\s*-+\s*\|$/.test(lines[at + 1] ?? '')) return null;
  const rows = [];
  for (const l of lines.slice(at + 2)) {
    if (!l.startsWith('|')) break;
    // 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る。
    const cells = l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
    if (cells.length !== 2 || !/^\d+$/.test(cells[0]) || cells[1] === '') return null;
    rows.push([Number(cells[0]), cells[1]]);
  }
  return rows.length > 0 ? rows : null;
}

const union = new Map();
for (const file of files) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    stop(`レビュアーの返り値のファイル ${file} を読めない(${e.code ?? e.message})。`, 'step 8-1 で、レビュアーの返り値をこのパスに書いたかを確かめてから、もう一度実行する。');
  }
  const rows = parse(text);
  if (rows === null) {
    const first = text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '空の返り値';
    stop(`レビュアー の返り値が決めた形と違う(${first.trim()})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
  }
  // 同じ値の番号の行が 2 件あるときは、最初に集めた行の足りない記述を使う。
  for (const [n, desc] of rows) if (!union.has(n)) union.set(n, desc);
}

if (union.size === 0) {
  console.log('指摘なし');
  process.exit(0);
}
console.log(HEADER);
console.log('|---|---|');
for (const n of [...union.keys()].sort((a, b) => a - b)) console.log(`| ${n} | ${union.get(n)} |`);
process.exit(1);
