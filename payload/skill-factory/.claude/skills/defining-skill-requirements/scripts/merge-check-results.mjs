#!/usr/bin/env node
// 目的: レビュアー 2 人の返り値の JSON を形と答えの番号で確かめ、指摘を集め、答えの番号か語と項目の組が同じ指摘を 1 件にし、答えの番号の指摘を答えの一覧の順に、語の指摘をそのあとに語と項目の順に並べた指摘の和集合の表を作る
// 引数: "<レビュアー 1 人目の返り値の JSON>" "<レビュアー 2 人目の返り値の JSON>" "<突き合わせの材料の JSON>"
// 読むもの: 引数の 3 つのファイルと、このスクリプトの 1 つ上の references/ のレビュアーの返り値.schema.json、レビュアーの返り値.つながり.json、突き合わせの材料.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(標準出力に、指摘の和集合の表か「指摘なし」を出す)
// 終了コード: 0 は和集合を出した。1 は材料の JSON が形に外れる。2 は引数の誤り。5 は返り値が形か答えの番号の確かめに外れる(外れの行は、返り値のファイルのパスで始まる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 3) {
  stop(2, 'merge-check-results.mjs の引数が、2 つの返り値の JSON と突き合わせの材料の JSON の 3 つでない。', 'スキルの step 8-4 のとおりに引数を渡して、もう一度実行する。');
}
const [r1, r2, json] = args;
const refs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');

const material = checkShape(path.join(refs, '突き合わせの材料.schema.json'), json);
if (material.code !== 0) {
  stop(1, `突き合わせの材料 ${json} が形と違う(${material.lines.join('。')})。`, '外れの行を確かめてから、もう一度実行する。');
}

const bad = [];
for (const file of [r1, r2]) {
  const shape = checkShape(path.join(refs, 'レビュアーの返り値.schema.json'), file);
  // 答えの番号は、突き合わせの材料の答えの一覧にある番号だけを受ける。ない番号の指摘は、直す箇所が決まらない
  const checked = shape.code === 0 ? checkLinks(path.join(refs, 'レビュアーの返り値.つながり.json'), file, path.dirname(json)) : shape;
  bad.push(...checked.lines.map((l) => `${file} ${l}`));
}
if (bad.length > 0) {
  stop(5, `レビュアーの返り値が、決めた形か答えの番号の確かめに外れた(${bad.join('。')})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
}

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const order = read(json)['答えの一覧'].map((a) => a['番号']);
const answers = new Map();
const words = new Map();
// 同じ組の指摘が 2 件あるときは、先に起動したレビュアーの指摘を使う
for (const r of [read(r1), read(r2)]) {
  for (const a of r['答えの指摘']) if (!answers.has(a['番号'])) answers.set(a['番号'], a['足りない記述']);
  for (const w of r['語の指摘']) {
    const key = JSON.stringify([w['語'], w['項目']]);
    if (!words.has(key)) words.set(key, w['読みの候補'].join('、'));
  }
}
if (answers.size + words.size === 0) {
  process.stdout.write('指摘なし\n');
  process.exit(0);
}

// 下書きを直す順を、答えの一覧の順にそろえる
const answerRows = [...answers].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([no, text]) => [no, 'なし', text]);
// 語の指摘は、同じ返り値から毎回同じ並びを作れるように、語と項目の文字の符号の順に並べる
const wordRows = [...words].map(([key, text]) => [...JSON.parse(key), text]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
// 指摘の文の改行と | で、表の行と列がずれないようにする
const cell = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|');
const out = ['| 答えの番号か語 | 項目 | 足りない記述か 2 通りの読み |', '|---|---|---|', ...[...answerRows, ...wordRows].map((r) => `| ${r.map(cell).join(' | ')} |`)];
process.stdout.write(`${out.join('\n')}\n`);
