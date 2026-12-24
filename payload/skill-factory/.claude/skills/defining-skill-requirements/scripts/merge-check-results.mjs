#!/usr/bin/env node
// 目的: レビュアー 2 人の返り値の表の行を集め、答えの番号か語と項目の組が同じ行を 1 件にし、答えの番号の行を答えの一覧の順に、語の行をそのあとに語と項目の順に並べた指摘の和集合を作る(step 8-4)
// 引数: "<レビュアー 1 人目の返り値のファイル>" "<レビュアー 2 人目の返り値のファイル>" "<突き合わせの材料の JSON>"
// 読むもの: 2 つの返り値のファイルと、突き合わせの材料の JSON の欄「答えの一覧」
// 書くもの: なし(標準出力に、指摘の和集合の表か「指摘なし」を出す)
// 終了コード: 0 は和集合を出した。1 は返り値か材料の JSON が形と違う。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 3) {
  stop(2, 'merge-check-results.mjs の引数が、2 つの返り値のファイルと突き合わせの材料の JSON の 3 つでない。', 'スキルの step 8-4 のとおりに引数を渡して、もう一度実行する。');
}
const [r1, r2, json] = args;

const HEADER = '| 答えの番号か語 | 項目 | 足りない記述か 2 通りの読み |';
const SEP = '|---|---|---|';
// 返り値は「指摘なし」の 1 行か、見出しと区切りと 1 件 1 行の 3 列の表(references/要件定義書の雛形と判定の基準.md の「サブエージェントが返す書式」の章)
const parse = (file) => {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8').trim();
  } catch {
    stop(1, `レビュアーの返り値 ${file} を読めない。`, 'スキルをもう一度実行する。');
  }
  if (text === '指摘なし') return [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  if (lines[0] !== HEADER || lines[1] !== SEP || lines.length < 3) {
    stop(1, `レビュアーの返り値 ${file} が、決めた形と違う(${lines[0] ?? ''})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
  }
  return lines.slice(2).map((l) => {
    const cells = l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length !== 3) stop(1, `レビュアーの返り値 ${file} の行が 3 列でない(${l})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
    return cells;
  });
};

let order;
try {
  order = JSON.parse(fs.readFileSync(json, 'utf8'))['答えの一覧'].map((a) => a['番号']);
} catch {
  stop(1, `突き合わせの材料 ${json} から、欄「答えの一覧」の番号を読めない。`, 'スキルをもう一度実行する。');
}

// 同じ組の行が 2 件あるときは、最初に集めた行(1 人目の返り値の側)を使う
const seen = new Map();
for (const row of [...parse(r1), ...parse(r2)]) {
  const key = `${row[0]}\u0000${row[1]}`;
  if (!seen.has(key)) seen.set(key, row);
}
const rows = [...seen.values()];
if (rows.length === 0) {
  process.stdout.write('指摘なし\n');
  process.exit(0);
}

// 観点 1 の行は列「項目」が「なし」で、答えの番号を持つ。答えの一覧にない番号は、答えの一覧の番号の後ろに、集めた順で置く
const answerRows = rows.filter((r) => r[1] === 'なし');
const wordRows = rows.filter((r) => r[1] !== 'なし');
const rank = (r) => (order.indexOf(r[0]) < 0 ? order.length : order.indexOf(r[0]));
answerRows.sort((a, b) => rank(a) - rank(b));
// 語の行は、語、項目の文字の符号の順に並べる(実行ごとに同じ並びにするため)
wordRows.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
const out = [HEADER, SEP, ...[...answerRows, ...wordRows].map((r) => `| ${r.join(' | ')} |`)];
process.stdout.write(`${out.join('\n')}\n`);
