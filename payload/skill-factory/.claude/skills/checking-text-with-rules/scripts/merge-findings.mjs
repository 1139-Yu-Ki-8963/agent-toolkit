#!/usr/bin/env node
// 目的: 2 人のレビュアーの返り値の指摘を集め、ファイル:行と根拠と引用が同じ指摘を 1 件にまとめた指摘の一覧を出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の レビュアーの返り値-1.md、レビュアーの返り値-2.md、対象のファイルの一覧.json
// 書くもの: なし(指摘の一覧を標準出力に出す)
// 終了コード: 0 は出せた。2 は引数の誤りか、ファイルを読めないか、返り値が決めた形でない
import fs from 'node:fs';
import path from 'node:path';

const fail = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp || rest.length > 0) fail('引数が、一時フォルダのパスの 1 つでない。', '一時フォルダのパスを渡して、もう一度実行する。');
const read = (name) => {
  try { return fs.readFileSync(path.join(tmp, name), 'utf8').replace(/\r\n/g, '\n'); } catch (e) { return fail(`指摘の一覧の文を作れない(${path.join(tmp, name)} を読めない(${e.code}))。`, 'このファイルを書いたかを確かめてから、もう一度実行する。'); }
};
// 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る
const cellsOf = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());

// 返り値 1 つを、指摘の行にする。「指摘なし」は 0 行とする
const parse = (name) => {
  const text = read(name).trim();
  if (text === '指摘なし') return [];
  if (text.startsWith('読めないファイル')) fail(`レビュアーが、ファイルを読めずに判定を止めた(${text.split('\n')[0]})。`, 'そのファイルを読めるかを確かめてから、もう一度実行する。');
  const lines = text.split('\n').map((l) => l.trim());
  const at = lines.indexOf('## 指摘');
  const rows = at < 0 ? [] : lines.slice(at + 1).filter((l) => l.startsWith('|') && !/^\|\s*:?-/.test(l)).slice(1).map(cellsOf);
  if (rows.length === 0 || rows.some((c) => c.length !== 5 || c.includes(''))) fail(`${path.join(tmp, name)} が、「指摘なし」か、見出し「## 指摘」と 5 列の表を持つ形でない。`, 'レビュアーの返り値の形を確かめてから、もう一度実行する。');
  return rows;
};

// 鍵(ファイル:行、根拠、引用)が同じ指摘は、先に集めた行を残す
const found = new Map();
for (const row of [1, 2].flatMap((n) => parse(`レビュアーの返り値-${n}.md`))) {
  const key = JSON.stringify(row.slice(0, 3));
  if (!found.has(key)) found.set(key, row);
}
// ファイル:行の順に並べる。行の番号は、数として比べる
const place = (row) => { const m = /^(.*):(\d+)/.exec(row[0].replaceAll('`', '')); return m ? [m[1], Number(m[2])] : [row[0], 0]; };
const rows = [...found.values()].sort((a, b) => {
  const [fileA, lineA] = place(a);
  const [fileB, lineB] = place(b);
  return fileA === fileB ? lineA - lineB : fileA < fileB ? -1 : 1;
});
const count = JSON.parse(read('対象のファイルの一覧.json')).対象のファイルの一覧.length;
const table = rows.length === 0 ? ['指摘なし'] : ['| ファイル:行 | 根拠 | 引用 | 違反の内容 | 直し方の案 |', '|---|---|---|---|---|', ...rows.map((c) => `| ${c.join(' | ')} |`)];
console.log(['## 指摘の一覧', ...table, '', `比べたファイル: ${count} 件`, `指摘: ${rows.length} 件`, ...(rows.length === 0 ? [] : ['', '指摘の一覧は、スキル fixing-text-with-rules に渡してください。'])].join('\n'));
