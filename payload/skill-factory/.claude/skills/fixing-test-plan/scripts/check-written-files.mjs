#!/usr/bin/env node
// 目的: 書く一覧の 1 件ごとに、実行者がファイルを書くツールで書いた書くパスの中身が、一時フォルダの中のパスの中身と 1 字も違わないかを確かめる(step 4-2)
// 引数: "<書く一覧のファイル>"(write-test-plan.mjs が書いた <一時フォルダのパス>/書く一覧.json)
// 読むもの: <書く一覧のファイル>、その欄「書く一覧」の書くパスと一時フォルダの中のパス。形の確かめのための references/書く一覧.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて同じ(書く一覧が 0 件のときを含む)。1 は書くパスがないか、中身が違う。2 は引数の誤りか、書く一覧のファイルを読めないか形に合わないか、形の確かめを実行できないか、一時フォルダの中のパスを読めない
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, misfits } from './lib-plan.mjs';

const [listFile, ...extra] = process.argv.slice(2);
if (!listFile || extra.length > 0 || path.basename(listFile) !== FILES.list) usage('node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<一時フォルダのパス>/書く一覧.json"');

const NEXT = 'step 3-3 の write-test-plan.mjs が終了コード 4 で終わったかを確かめてから、もう一度実行する。';
let list;
try { list = JSON.parse(fs.readFileSync(listFile, 'utf8'))['書く一覧']; } catch (e) {
  stop(`書く一覧のファイル ${listFile} を読めない(${e.code ?? e.message})。`, NEXT, { code: 2 });
}
const lines = misfits(path.dirname(listFile), FILES.list);
if (lines.length > 0) stop(`書く一覧のファイル ${listFile} が、形のファイルに合わない(${lines.length} 件。${lines[0]})。`, NEXT, { code: 2, lines });

const bad = [];
for (const { 書くパス: target, 一時フォルダの中のパス: staged } of list) {
  let want;
  try { want = fs.readFileSync(staged); } catch {
    stop(`一時フォルダの中のパス ${staged} を読めない。`, NEXT, { code: 2 });
  }
  // 中身はバイトの並びで比べる。行末の改行や文字の欠けも違いとして見つける
  if (!fs.existsSync(target)) bad.push(`${target}(ない)`);
  else if (!fs.readFileSync(target).equals(want)) bad.push(`${target}(${staged} と中身が違う)`);
}
if (bad.length > 0) {
  stop(`ファイルを書くツールで書いた中身が、書く中身と違う: ${bad.join('、')}。`, '書くパスのファイルと、それを書いたファイルを書くツールの結果を確かめてから、もう一度実行する。');
}
process.exit(0);
