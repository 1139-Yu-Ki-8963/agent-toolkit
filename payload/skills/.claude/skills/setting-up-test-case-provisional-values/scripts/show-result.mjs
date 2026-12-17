#!/usr/bin/env node
// 目的: 決めた値の一覧から件数を数え、「仮を決めました」の表示を標準出力に出す(step 8-3)
// 引数: "<決めた値の一覧.json>" "<新しい版の JSON のパス>" "<決めた記録のパス>" "<HTML のパス>"
// 読むもの: <決めた値の一覧.json>
// 書くもの: なし。標準出力に表示を出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した。1 は決めた値の一覧を読めない。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const args = process.argv.slice(2);
if (args.length !== 4) stop(2, '引数が 4 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<決めた値の一覧.json>" "<新しい版の JSON のパス>" "<決めた記録のパス>" "<HTML のパス>" の形で、もう一度実行する。');
const [listPath, jsonPath, recordPath, htmlPath] = args;
let list;
try { list = JSON.parse(fs.readFileSync(listPath, 'utf8')); } catch (e) {
  stop(1, `決めた値の一覧 ${listPath} を読めない(${e.code ?? e.message})。`, 'step 6-1 を実行したかを確かめてから、もう一度実行する。');
}
const values = list['決めた値'] ?? [];
const fresh = values.filter((v) => v['由来'] === '今回の答え').length;
const carried = values.filter((v) => v['由来'] === '前の回の決定').length;
const skipped = (list['今は決めない'] ?? []).length;
console.log([
  '**仮を決めました**',
  `- 決めた仮の件数: ${fresh} 件`,
  `- 今は決めない仮の件数: ${skipped} 件`,
  `- 前の回の決定を使った仮の件数: ${carried} 件`,
  `- 新しい版のテストケースの JSON: ${jsonPath}`,
  `- 決めた記録: ${recordPath}`,
  `- テスト仕様書の HTML: ${htmlPath}`,
].join('\n'));
