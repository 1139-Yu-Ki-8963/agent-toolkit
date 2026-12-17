#!/usr/bin/env node
// 目的: 元のテストケースの JSON のバイト列が、step 3-3 で記録したハッシュと同じかを確かめる(step 7-6)
// 引数: "<テストケースの JSON>" "<一時フォルダ>"
// 読むもの: <テストケースの JSON>、<一時フォルダ>/元のハッシュ.txt
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は同じ。1 は違うか、読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const [jsonPath, tmp] = process.argv.slice(2);
if (!jsonPath || !tmp || process.argv.length !== 4) {
  stop(2, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/check-original-unchanged.mjs" "<テストケースの JSON>" "<一時フォルダ>" の形で、もう一度実行する。');
}
let before;
let now;
try {
  before = fs.readFileSync(path.join(tmp, '元のハッシュ.txt'), 'utf8').trim();
  now = crypto.createHash('sha256').update(fs.readFileSync(jsonPath)).digest('hex');
} catch (e) {
  stop(1, `元のハッシュか ${jsonPath} を読めない(${e.code ?? e.message})。`, 'step 3-3 を実行したか、ファイルの場所を確かめてから、もう一度実行する。');
}
if (before !== now) stop(1, `元のテストケースの JSON ${jsonPath} が、step 3-3 のあとに変わった。`, '元の JSON を step 3-3 の時点の中身に戻してから、もう一度実行する。');
