#!/usr/bin/env node
// 目的: 仕分けの結果、変更の位置、書き直し後の規則の文、参照の一覧と、置き場のファイルの今の文から、step 3-8 の質問の前に出す変更の案の文面を組み、標準出力に出す(文面の行の決まりは assets/手順の進め方/変更の案の表示.md)
// 引数: "<一時フォルダのパス>" "<変更の内容>"
// 読むもの: <一時フォルダのパス>/入力の一覧.json、仕分けの結果.json、変更の位置.json、書き直し後の規則の文.json、参照の一覧.json、置き場のファイル
// 書くもの: 標準出力に変更の案の文面。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。1 は中止(一時フォルダの JSON か置き場のファイルを読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { readJson, toLines, currentText } from './lib-change.mjs';

const [tmp, request] = process.argv.slice(2);
if (!tmp || request === undefined) {
  console.error('引数が足りない。node scripts/show-plan.mjs "<一時フォルダのパス>" "<変更の内容>" の形で実行してください。');
  process.exit(2);
}

let inputs; let sorting; let position; let rule; let refs; let placeLines;
try {
  inputs = readJson(path.join(tmp, '入力の一覧.json'));
  sorting = readJson(path.join(tmp, '仕分けの結果.json'));
  position = readJson(path.join(tmp, '変更の位置.json'));
  rule = readJson(path.join(tmp, '書き直し後の規則の文.json'));
  refs = readJson(path.join(tmp, '参照の一覧.json'));
  placeLines = toLines(fs.readFileSync(inputs.規約の一式のパス[position.置き場のファイル], 'utf8'));
} catch (e) {
  console.error(`理由: 変更の案の文面の材料を読めない(${e.message.split('\n')[0]})。`);
  console.error(`ユーザーが次にすること: ${tmp} の JSON と置き場のファイルを確かめてから、もう一度実行する。`);
  process.exit(1);
}

// 一覧の値は読点で区切り、0 件は「なし」(全スキル共通の決まりの「2. チャットへの表示の書式」)
const list = (a) => (Array.isArray(a) && a.length > 0 ? a.join('、') : 'なし');
// 2 行以上の文は、1 行目を値の位置に、2 行目からを 2 つの空白で字下げした続きの行に置く
const multi = (label, text) => {
  const ls = Array.isArray(text) ? text : String(text).split('\n');
  return [`- ${label}: ${ls[0] ?? ''}`, ...ls.slice(1).map((l) => `  ${l}`)];
};

const out = ['**変更の案**'];
out.push(`- 元の依頼と種類: ${request}、${list(sorting.依頼の決まりの一覧.map((r) => `${r.文}(${r.種類})`))}`);
out.push(`- 確かめた結果と依頼を変える案: ${list(sorting.確かめた結果.map((r) => `${r.確かめること}: ${r.結果}`))}、${list(sorting.依頼を変える案)}`);
out.push(`- この回で扱わない決まり: ${list(sorting.この回で扱わない決まり)}`);
const place = `${position.変更の種類}、${position.置き場のファイル}(${inputs.規約の一式のパス[position.置き場のファイル]})の ${position.置く規約か節}、${position.置く位置}、${position.規則の番号 === 'なし' ? '規則の番号なし' : `規則${position.規則の番号}`}:${position.観点}`;
const hit = position.当たる規約か節 !== 'なし' ? `(内容が当たる規約か節: ${position.当たる規約か節})` : '';
out.push(`- 置き場と位置: ${place}${hit}`);
out.push(...multi('前の文', currentText(placeLines, position)));
out.push(...multi('後の文', rule.規則の文));
const term = rule.新しい語 === 'なし' ? 'なし' : rule.新しい語.行;
out.push(`- 新しい語と決定の記録の行: ${term}、${rule.決定の記録の行}`);
const table = refs.観点の対応表 === 'なし' ? 'なし' : refs.観点の対応表.map((r) => `規則「${r.前}」→規則「${r.後}」`).join('、');
const files = refs.参照のあるファイルの一覧 === 'なし' ? 'なし' : refs.参照のあるファイルの一覧.join('、');
const dels = refs.消す規則への参照の一覧 === 'なし' ? 'なし' : refs.消す規則への参照の一覧.map((r) => `${r.パス}:${r.行の番号}`).join('、');
out.push(`- 観点と参照: ${table}、${files}、${dels}`);
out.push('');
if (Array.isArray(sorting.依頼を変える案) && sorting.依頼を変える案.length > 0) {
  out.push('元の依頼の置き場と文で反映するときは、「案を直す」を選び、回答にその旨を書いてください。');
}
if (refs.消す規則への参照の一覧 !== 'なし') {
  out.push('消したあとの、消す規則への参照の行は、ユーザーが直してください。');
}
out.push('直したいときは、どこを、どのように直すかを回答に書いてください。');
process.stdout.write(out.join('\n') + '\n');
