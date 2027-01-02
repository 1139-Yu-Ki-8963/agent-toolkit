#!/usr/bin/env node
// 目的: 書く一覧の 1 件ごとに、実行者がファイルを書くツールで書いた書くパスの中身が、一時フォルダの中のパスの中身と 1 字も違わないかを確かめる
// 引数: "<書く一覧のファイル>"(write-structure-plan.mjs が書いた <一時フォルダのパス>/書く一覧.json)
// 読むもの: <書く一覧のファイル>、その欄「書く一覧」の書くパスと一時フォルダの中のパス、このスクリプトの 1 つ上の references/ の 書く一覧.schema.jsonと、共通の 確かめる.mjs
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて同じ(書く一覧が 0 件のときを含む)。1 は書くパスがないか、中身が違うか、書く一覧のファイルが形に外れるか、一時フォルダの中のパスを読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [listFile, ...extra] = process.argv.slice(2);
if (!listFile || extra.length > 0) {
  stop(2, '書いた構成の案を比べるスクリプトの引数が、"<書く一覧のファイル>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<一時フォルダのパス>/書く一覧.json" の形で、もう一度実行する。');
}

// 読む直前に形で確かめる。欄が抜けた一覧を 0 件として通すのを防ぐ
const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '書く一覧.schema.json'), listFile);
if (shape.code !== 0) stop(1, `書く一覧のファイル ${listFile} が形と違う(${shape.lines.join('。')})。`, 'step 9-1 の write-structure-plan.mjs が終了コード 0 で終わったかを確かめてから、もう一度実行する。');
const list = JSON.parse(fs.readFileSync(listFile, 'utf8'))['書く一覧'];

const bad = [];
for (const { 書くパス: target, 一時フォルダの中のパス: staged } of list) {
  let want;
  try { want = fs.readFileSync(staged); } catch {
    stop(1, `一時フォルダの中のパス ${staged} を読めない。`, 'step 9-1 からもう一度実行する。');
  }
  // 中身はバイトの並びで比べる。行末の改行や文字の欠けも違いとして見つける
  if (!fs.existsSync(target)) bad.push(`${target}(ない)`);
  else if (!fs.readFileSync(target).equals(want)) bad.push(`${target}(${staged} と中身が違う)`);
}
if (bad.length > 0) {
  stop(1, `ファイルを書くツールで書いた中身が、書く中身と違う: ${bad.join('、')}。`, '書くパスのファイルと、それを書いたファイルを書くツールの結果を確かめてから、もう一度実行する。');
}
process.exit(0);
