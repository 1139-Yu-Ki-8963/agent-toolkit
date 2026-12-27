#!/usr/bin/env node
// 目的: 調べ直しの結果の、4 つの状態の件数と、残ったずれの番号と理由と、書いた 2 つのファイルのパスを、チャットに出す形で標準出力に出す
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/調べ直しの記録.json、記録が指す調べ直しの結果.json、references/整列の指摘の一覧.schema.json
// 書くもの: なし
// 終了コード: 0 は出した。2 は、引数がないか、記録か結果を読めない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import path from 'node:path';
import { readList } from './alignment-list.mjs';
import { STATES, stateCounts, stateOf } from './render-report.mjs';
import { isMain, parseArgs, readChecked, runMain } from './temp-json.mjs';

// パスは、作業フォルダからの相対パスで出す
export function summary(list) {
  const rel = (file) => path.relative(list.project, file).split(path.sep).join('/');
  const of = (s) => list.results.filter((r) => r.properties.状態 === s);
  const rest = STATES.slice(1).flatMap((s) => of(s).map((r) => `  - ${r.properties.number}(${stateOf(r.properties)}): ${r.message.text}`));
  return [`**${list.props.画面のパス}(${list.props.回} 回目)**`, `- 件数: ${stateCounts(list.results).map((x) => `${x.状態} ${x.件数} 件${x.添え書き}`).join('、')}`, `- 残ったずれ: ${rest.length === 0 ? 'なし' : ''}`, ...rest, `- 調べ直しの結果.html: ${rel(path.join(path.dirname(list.file), '調べ直しの結果.html'))}`, `- 調べ直しの結果.json: ${rel(list.file)}`].join('\n');
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/show-recheck.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const { 画面 } = readChecked('調べ直しの記録', path.join(tmp, '調べ直しの記録.json'));
  console.log(['**調べ直しの結果**', ...画面.map((s) => summary(readList(s.一覧)))].join('\n\n'));
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
