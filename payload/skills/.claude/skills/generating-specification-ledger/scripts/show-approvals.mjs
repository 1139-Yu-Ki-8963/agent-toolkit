#!/usr/bin/env node
// 目的: 承認の結果を、候補ごとの塊で標準出力に出す。実行者は、この出力をそのままチャットに表示する
// 引数: "<承認の結果.json>" "<承認の候補.json>"
// 読むもの: 引数の 2 ファイル(読む直前に形のファイルで確かめる)
// 書くもの: なし(標準出力に表示を出す)
// 終了コード: 0 は出した。1 は入力の JSON が形に外れる。2 は引数の誤り
import { checkShape, fail, readJson } from './ledger-lib.mjs';

if (process.argv.length !== 4) fail('引数が 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/show-approvals.mjs" "<承認の結果.json>" "<承認の候補.json>" の形で実行する', 2);
const [resPath, candPath] = process.argv.slice(2);
checkShape('承認の結果', resPath);
checkShape('承認の候補', candPath);
const res = readJson(resPath);
const cands = new Map(readJson(candPath).候補.map((c) => [c.番号, c]));
const blocks = res.結果.map((r) => {
  const c = cands.get(r.候補の番号);
  return [`**候補-${r.候補の番号}**`, `- 種類: ${c.種類}`, `- 上流のキー: ${c.上流のキー ?? 'なし'}`, `- 下流のキー: ${c.下流のキー ?? 'なし'}`, `- 答え: ${r.答え}`, `- 決めた人: ${res.決めた人}`, `- 決めた日: ${res.決めた日}`].join('\n');
});
console.log(blocks.length ? blocks.join('\n\n') : '承認する候補はありませんでした。');
