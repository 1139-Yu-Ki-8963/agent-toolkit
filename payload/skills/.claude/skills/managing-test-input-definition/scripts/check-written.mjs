#!/usr/bin/env node
// 目的: run.mjs が書いたあとに、定義と確認の画面があり、定義が JSON として読めて形に合うかを確かめる
// 引数: <新しく作る|直す|画面を作り直す|確かめる> <この定義のファイル>
// 読むもの: 入力の定義、references/入力の定義.schema.json、.tools/node_modules の Ajv、定義と同じフォルダの「入力の定義を確かめる.html」
// 書くもの: なし
// 終了コード: 0 は確かめに通った(確かめるは、見るものがない)。1 は通らない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS, SCREEN_NAME } from './field-names.mjs';
import { reasonLines, shapeErrors } from './shape-errors.mjs';

const [action, defPath] = process.argv.slice(2);
if (!ACTIONS.includes(action) || !defPath) {
  console.error('理由: 引数が、node check-written.mjs <すること> <この定義のファイル> の形でない\nユーザーが次にすること: もう一度依頼する');
  process.exit(2);
}
if (action !== '確かめる') {
  const screen = path.join(path.dirname(defPath), SCREEN_NAME);
  const bad = [];
  if (!fs.existsSync(defPath)) bad.push(`${defPath}(検査: ファイルがあるか)`);
  else {
    let def;
    let read = false;
    // 先頭の BOM は JSON.parse が受け付けないので、除いて読む
    try { def = JSON.parse(fs.readFileSync(defPath, 'utf8').replace(/^\uFEFF/, '')); read = true; } catch (e) { bad.push(`${defPath}(検査: JSON として読めるか。${e.message})`); }
    if (read) {
      try {
        const errors = shapeErrors(def, '入力の定義');
        if (errors.length) bad.push(`${defPath}(検査: 形のファイルに合うか。${errors.map((e) => e.text).join(' / ')})`);
      } catch (e) {
        console.error(reasonLines(e, 'もう一度依頼する'));
        process.exit(1);
      }
    }
  }
  if (!fs.existsSync(screen)) bad.push(`${screen}(検査: ファイルがあるか)`);
  else if (!fs.statSync(screen).size) bad.push(`${screen}(検査: 空でないか)`);
  if (bad.length) {
    console.error(`理由: 書いたファイルが確かめに合わない: ${bad.join('、')}\nユーザーが次にすること: 挙がったファイルと定義のフォルダを確かめて、もう一度依頼する`);
    process.exit(1);
  }
}
console.log('入力の定義と確認の画面の確かめ: 通った');
