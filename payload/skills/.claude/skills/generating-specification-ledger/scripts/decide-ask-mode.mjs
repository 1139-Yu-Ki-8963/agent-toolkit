#!/usr/bin/env node
// 目的: 承認の候補の件数から聞き方を決め(4 件まで、5 件から 10 件、11 件以上)、候補を番号の順に 10 件ずつの組に分け、組ごとに人へ出す質問の文を作り、聞いた組を一時フォルダに記録する
// 引数: "<一時フォルダ>" [--候補 <聞く候補の番号をコンマで区切った並び>](並びを渡したときは、その番号の候補だけを聞き直し、聞いた組の一覧に組を足す)
// 読むもの: <一時フォルダ>/承認の候補.json、<一時フォルダ>/記載の一覧の下書き.json、--候補 を渡したときは <一時フォルダ>/聞いた組の一覧.json(あるとき)
// 書くもの: <一時フォルダ>/聞いた組の一覧.json(標準出力に聞き方、件数、質問の文の一覧(組ごとの組の番号と質問の文)の JSON)
// 終了コード: 0 は聞く候補が 1 件以上。5 は聞く候補が 0 件(聞き取りを飛ばす)。1 は入力の JSON が形に外れる。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { checkShape, fail, readJson, textByKey, writeJson } from './ledger-lib.mjs';

const GROUP = 10;
const args = process.argv.slice(2);
let only = null;
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--候補') {
    const v = args[++i] ?? '';
    if (!/^[0-9]+(,[0-9]+)*$/.test(v)) fail('--候補 の値が、番号をコンマで区切った並びでない', '--候補 1,3,5 の形で渡す', 2);
    only = new Set(v.split(',').map(Number));
  } else pos.push(args[i]);
}
if (pos.length !== 1) fail('引数が合わない', 'node "<SKILL.md があるフォルダ>/scripts/decide-ask-mode.mjs" "<一時フォルダ>" の形で実行する', 2);
const tmp = pos[0];
checkShape('承認の候補', path.join(tmp, '承認の候補.json'));
const all = readJson(path.join(tmp, '承認の候補.json')).候補;
// 候補は文を持たないので、仕様のトレーサビリティの下書きからキーで文を引く
const text = textByKey(readJson(path.join(tmp, '記載の一覧の下書き.json')));
if (only) for (const n of only) if (!all.some((c) => c.番号 === n)) fail(`聞く候補の番号 ${n} が候補にない`, '候補の番号から選び直す', 2);
// 聞く順を入力の並びに依らず同じにするため、番号の小さい順に並べる
const cands = (only ? all.filter((c) => only.has(c.番号)) : all).slice().sort((a, b) => a.番号 - b.番号);
if (cands.length === 0) process.exit(5);
const n = cands.length;
const mode = n <= 4 ? '4件まで' : n <= 10 ? '5件から10件' : '11件以上';
const block = (c) => [
  `**候補-${c.番号}**`,
  `- 種類: ${c.種類}`,
  c.上流のキー ? `- 上流の記載: ${c.上流のキー} ${text.get(c.上流のキー)}` : '- 上流の記載: なし(上流に引き継ぎ元がない、という案)',
  ...(c.下流のキー ? [`- 下流の記載: ${c.下流のキー} ${text.get(c.下流のキー)}`] : ['- 下流の記載: なし(下流に引き継がれていない、という案)']),
  `- 根拠: ${c.根拠}`,
].join('\n');
const guide = [
  '答えの書き方:',
  '- 1 行に 1 つ、「候補-<番号>: 承認」「候補-<番号>: 承認しない」「候補-<番号>: 今は決めない」のどれかで書く。',
  '- すべて承認するときは、「すべて承認」の 1 行でよい。',
  '- 決めた人の名前を残すときは、「決めた人: <名前>」の 1 行を足す。',
  '- 書かなかった候補は、今は決めない候補になる。',
].join('\n');
const groups = [];
// 10 件ずつの組に分ける
for (let i = 0; i < n; i += GROUP) groups.push(cands.slice(i, i + GROUP));
const asked = path.join(tmp, '聞いた組の一覧.json');
let first = 1;
let previous = [];
if (only && fs.existsSync(asked)) {
  checkShape('聞いた組の一覧', asked);
  previous = readJson(asked).聞いた組;
  first = previous.reduce((m, g) => Math.max(m, g.組の番号), 0) + 1;
}
const questions = groups.map((g, i) => {
  const head = groups.length > 1 ? `承認してほしい候補が ${n} 件あります。${GROUP} 件ずつ聞きます。これは ${i + 1} 組目で、全 ${groups.length} 組です。` : `承認してほしい候補が ${n} 件あります。`;
  return { 組の番号: first + i, 質問の文: [head, '', g.map(block).join('\n\n'), '', guide].join('\n') };
});
writeJson(asked, { 版: '1', 聞いた組: [...previous, ...groups.map((g, i) => ({ 組の番号: first + i, 候補の番号: g.map((c) => c.番号) }))] });
checkShape('聞いた組の一覧', asked);
console.log(JSON.stringify({ 聞き方: mode, 件数: n, 質問の文の一覧: questions }));
