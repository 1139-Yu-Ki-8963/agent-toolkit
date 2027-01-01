#!/usr/bin/env node
// 目的: 書く一覧の 1 件ごとに、実行者がファイルを書くツールで書いた書くパスの中身が、一時フォルダの中のパスの中身と 1 字も違わないかを確かめる(step 4-4)
// 引数: "<書く一覧のファイル>"(compare-state-json.mjs が書いた <一時フォルダのパス>/書く一覧.json)
// 読むもの: <書く一覧のファイル>、その欄「書く一覧」の書くパスと一時フォルダの中のパス
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて同じ(書く一覧が 0 件のときを含む)。1 は書くパスがないか、中身が違う。2 は引数の誤りか、書く一覧のファイルを読めないか、一時フォルダの中のパスを読めない
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [listFile, ...extra] = process.argv.slice(2);
if (!listFile || extra.length > 0) {
  stop(2, '書いた state.json を比べるスクリプトの引数が、"<書く一覧のファイル>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<一時フォルダのパス>/書く一覧.json" の形で、もう一度実行する。');
}

let list;
try {
  list = JSON.parse(fs.readFileSync(listFile, 'utf8'))['書く一覧'];
  if (!Array.isArray(list) || list.some((x) => typeof x?.['書くパス'] !== 'string' || typeof x?.['一時フォルダの中のパス'] !== 'string')) throw new Error('欄「書く一覧」の形が違う');
} catch (e) {
  stop(2, `書く一覧のファイル ${listFile} を読めない(${e.code ?? e.message})。`, 'step 4-1 の compare-state-json.mjs が終了コード 0 か 4 で終わったかを確かめてから、もう一度実行する。');
}

const bad = [];
for (const { 書くパス: target, 一時フォルダの中のパス: staged } of list) {
  let want;
  try { want = fs.readFileSync(staged); } catch {
    stop(2, `一時フォルダの中のパス ${staged} を読めない。`, 'step 3-2 からもう一度実行する。');
  }
  // 中身はバイトの並びで比べる。行末の改行や文字の欠けも違いとして見つける
  if (!fs.existsSync(target)) bad.push(`${target}(ない)`);
  else if (!fs.readFileSync(target).equals(want)) bad.push(`${target}(${staged} と中身が違う)`);
}
if (bad.length > 0) {
  stop(1, `ファイルを書くツールで書いた中身が、書く中身と違う: ${bad.join('、')}。`, '書くパスのファイルと、それを書いたファイルを書くツールの結果を確かめてから、もう一度実行する。');
}
process.exit(0);
