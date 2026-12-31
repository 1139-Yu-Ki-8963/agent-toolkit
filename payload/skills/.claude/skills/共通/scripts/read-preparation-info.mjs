#!/usr/bin/env node
// 目的: 前の版のスキルが書いた準備情報.json も止めずに読めるように、空の字の値を埋め、欄「プロジェクトが持つ部品」の件が形に合うかを確かめる
// 引数: なし(関数 fillEmpty と partProblems を import して使う)
// 読むもの: このスキルの references/準備情報.schema.json と、決まり 決まり/まとめ.sql/空の字を埋める.sql と 決まり/まとめ.sql/部品の件の形.sql
// 書くもの: なし(値を返す)
// 終了コード: なし(直接は実行しない)
import スキル from './スキル.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';

const SCHEMA = JSON.parse(fs.readFileSync(スキル.part(fileURLToPath(new URL('../references/準備情報.schema.json', スキル.anchor()))), 'utf8'));
// 前の版は、値が決まっていない欄を空の字で書けた。今の形は空の字を拒むので、説明の必須の欄は、この文で埋める(決まり 決まり/まとめ.sql/空の字を埋める.sql が同じ文を置く)
export const EMPTY_BEFORE = '前の版が空で書いた値';
// 空の字の値を、説明の必須の欄は EMPTY_BEFORE にし、値をそのまま使う必須の欄は空のまま残し、作りによって値がない欄は「なし」にし、なくてもよい欄と一覧の要素は除いた、新しい値を返す。filled は、埋めたか除いた欄の場所。none は、「なし」を入れた欄の場所と理由
// どの欄をどう扱うかは、決まり 決まり/まとめ.sql/空の字を埋める.sql が決める
export function fillEmpty(data) {
  return judgeSync({ rules: fileURLToPath(new URL('../../共通/scripts/決まり/まとめ.sql/空の字を埋める.sql', import.meta.url)), inputs: { 準備情報: { 中身: data }, 形: { 中身: SCHEMA } } }).出す物.埋め方;
}

// 部品の件を書くスキルが、書く件の外れだけで止まるための確かめ。ほかの欄の外れ(前の版の形で、足りない欄がある)では止まらない。合わない行の配列を返す
// 合否は 決まり/まとめ.sql/部品の件の形.sql が決める。形のファイルを読めないときは、その文で投げる
export function partProblems(data) {
  const bad = judgeSync({ rules: fileURLToPath(new URL('../../共通/scripts/決まり/まとめ.sql/部品の件の形.sql', import.meta.url)), inputs: { 準備情報: { 中身: data } } }).問題;
  if (bad[0]?.終了 === 2) throw new Error(bad[0].理由);
  return bad.map((p) => p.理由);
}
