#!/usr/bin/env node
// 目的: 元のテストケースの JSON のバイト列が、step 3-2 で記録したハッシュと同じかを確かめる(step 7-4)
// 引数: "<テストケースの JSON>" "<一時フォルダ>"
// 読むもの: <テストケースの JSON>、<一時フォルダ>/元のハッシュ.json(読む直前に ../references/元のハッシュ.schema.json で確かめる)
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は同じ。1 は違うか、読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkFileShape } from './hash-provisional.mjs';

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
  checkFileShape('元のハッシュ', path.join(tmp, '元のハッシュ.json'));
  before = JSON.parse(fs.readFileSync(path.join(tmp, '元のハッシュ.json'), 'utf8'))['元のハッシュ'];
  now = crypto.createHash('sha256').update(fs.readFileSync(jsonPath)).digest('hex');
} catch (e) {
  stop(1, `元のハッシュか ${jsonPath} を読めない(${e.code ?? e.message})。`, 'step 3-2 を実行したか、ファイルの場所を確かめてから、もう一度実行する。');
}
if (before !== now) stop(1, `元のテストケースの JSON ${jsonPath} が、step 3-2 のあとに変わった。`, '元の JSON を step 3-2 の時点の中身に戻してから、もう一度実行する。');
