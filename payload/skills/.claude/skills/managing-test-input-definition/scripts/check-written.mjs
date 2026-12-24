#!/usr/bin/env node
// 目的: run.mjs が書いたあとに、定義と確認の画面があり、定義が JSON として読めるかを確かめる。
// 引数: <新しく作る|直す|画面を作り直す|確かめる> <この定義のファイル>
// 読むもの: 入力の定義、定義と同じフォルダの「入力の定義を確かめる.html」
// 書くもの: なし
// 終了コード: 0 は確かめに通った(確かめるは、見るものがない)。1 は通らない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { SCREEN_NAME } from './field-names.mjs';

const [action, defPath] = process.argv.slice(2);
if (!['確かめる', '新しく作る', '直す', '画面を作り直す'].includes(action) || !defPath) {
  console.error('理由: 引数が、node check-written.mjs <すること> <この定義のファイル> の形でない\nユーザーが次にすること: もう一度依頼する');
  process.exit(2);
}
if (action !== '確かめる') {
  try {
    JSON.parse(fs.readFileSync(defPath, 'utf8').replace(/^\uFEFF/, '')); // BOM を除いて読む
    if (!fs.statSync(path.join(path.dirname(defPath), SCREEN_NAME)).size) throw new Error('確認の画面が空');
  } catch (e) {
    console.error(`理由: 書いたファイルを確かめられない(${e.message})\nユーザーが次にすること: 定義のフォルダを確かめて、もう一度依頼する`);
    process.exit(1);
  }
}
console.log('書いたファイルの確かめ: 通った');
