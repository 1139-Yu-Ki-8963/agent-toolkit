#!/usr/bin/env node
// 目的: レビュアー 2 人の返り値の JSON を形と値の番号で確かめ、値の番号が同じ指摘を 1 件に数えた指摘の和集合を作り、値の番号の順に並べた表か「指摘なし」の 1 行を標準出力に出す
// 引数: "<レビュアー 1 人目の返り値の JSON>" "<レビュアー 2 人目の返り値の JSON>" "<写す値の一覧の JSON>"
// 読むもの: 引数の 3 つのファイルと、このスクリプトの 1 つ上の references/ の レビュアーの返り値.schema.json、レビュアーの返り値.つながり.json、写す値の一覧.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(標準出力に、見出しの行と区切りの行と 1 件 1 行の表か、「指摘なし」の 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は指摘なし。1 は指摘が 1 件以上ある。2 は引数の誤り。5 は返り値が形か値の番号の確かめに外れる(外れの行は、返り値のファイルのパスで始まる)。6 は写す値の一覧が形に外れる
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
  stop(2, 'make-union.mjs の引数が、2 つの返り値の JSON と写す値の一覧の JSON の 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-union.mjs" "<レビュアー 1 人目の返り値の JSON>" "<レビュアー 2 人目の返り値の JSON>" "<写す値の一覧の JSON>" の形で、もう一度実行する。');
}
const [r1, r2, values] = args;
const refs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');

const material = checkShape(path.join(refs, '写す値の一覧.schema.json'), values);
if (material.code !== 0) {
  stop(6, `写す値の一覧 ${values} が形と違う(${material.lines.join('。')})。`, '外れの行を確かめてから、もう一度実行する。');
}
const bad = [];
for (const file of [r1, r2]) {
  const shape = checkShape(path.join(refs, 'レビュアーの返り値.schema.json'), file);
  // 値の番号は、写す値の一覧にある番号だけを受ける。ない番号の指摘は、直す箇所が決まらない
  const checked = shape.code === 0 ? checkLinks(path.join(refs, 'レビュアーの返り値.つながり.json'), file, path.dirname(values)) : shape;
  bad.push(...checked.lines.map((l) => `${file} ${l}`));
}
if (bad.length > 0) {
  stop(5, `レビュアーの返り値が、決めた形か値の番号の確かめに外れた(${bad.join('。')})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
}

const union = new Map();
for (const file of [r1, r2]) {
  // 同じ値の番号の指摘が 2 件あるときは、先に起動したレビュアーの足りない記述を使う
  for (const x of JSON.parse(fs.readFileSync(file, 'utf8'))['指摘']) if (!union.has(x['番号'])) union.set(x['番号'], x['足りない記述']);
}
if (union.size === 0) {
  console.log('指摘なし');
  process.exit(0);
}
// 指摘の文の改行と | で、表の行と列がずれないようにする
const cell = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|');
console.log('| 値の番号 | 足りない記述 |');
console.log('|---|---|');
// 下書きを直す順を、写す値の一覧の順にそろえるために、番号を数として並べる
for (const n of [...union.keys()].sort((a, b) => Number(a) - Number(b))) console.log(`| ${n} | ${cell(union.get(n))} |`);
process.exit(1);
