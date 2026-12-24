#!/usr/bin/env node
// 目的: 決めた値の一覧から、決めた仮と今は決めない仮を、仮ごとの塊にして標準出力に出す(step 6-2)。実行者は、この出力をそのままチャットに表示する
// 引数: "<決めた値の一覧.json>"
// 読むもの: <決めた値の一覧.json>(読む直前に ../references/決めた値の一覧.schema.json で確かめる)
// 書くもの: なし。標準出力に表示を出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した。1 は決めた値の一覧を読めないか、形に外れる。2 は引数の誤り
import fs from 'node:fs';
import { checkFileShape, fail } from './hash-provisional.mjs';

const args = process.argv.slice(2);
if (args.length !== 1) fail('引数が 1 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/show-decisions.mjs" "<決めた値の一覧.json>" の形で、もう一度実行する。', 2);
const [listPath] = args;
checkFileShape('決めた値の一覧', listPath);
const list = JSON.parse(fs.readFileSync(listPath, 'utf8'));
// 決めた仮の塊と、今は決めない仮の塊を、仮の番号の順に並べる
const blocks = [
  ...list['決めた値'].map((v) => ({
    n: v['仮の番号'],
    text: [`**仮-${v['仮の番号']}**`, ...('前の値' in v ? [`- 前の値: ${v['前の値']}`, `- 新しい値: ${v['決めた値']}`] : [`- 値: ${v['決めた値']}`]), `- 決めた人: ${v['決めた人']}`, `- 決めた日: ${v['決めた日']}`, `- 由来: ${v['由来']}`].join('\n'),
  })),
  ...list['今は決めない'].map((n) => ({ n, text: [`**仮-${n}**`, '- 値: 今は決めない'].join('\n') })),
].sort((a, b) => a.n - b.n);
console.log(blocks.length > 0 ? blocks.map((b) => b.text).join('\n\n') : '決めた仮も、今は決めない仮もありません。');
