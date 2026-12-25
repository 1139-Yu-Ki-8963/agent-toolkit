#!/usr/bin/env node
// 目的: 出力.json の「表示の行」を、行の頭の言葉を変えずに出す。表示の行の決まりは assets/手順の進め方/撮った画面の状態と結果.md
// 引数: "<一時フォルダ>"
// 読むもの: <一時フォルダ>/出力.json
// 書くもの: なし
// 終了コード: 0 は出した。2 は引数の誤り。5 は出力.json を読めない
import fs from 'node:fs';
import path from 'node:path';

const tmp = process.argv[2];
if (!tmp) { console.error('理由: 引数の一時フォルダがない\nユーザーが次にすること: node show-lines.mjs "<一時フォルダ>" の形で実行する'); process.exit(2); }
try {
  console.log(JSON.parse(fs.readFileSync(path.join(tmp, '出力.json'), 'utf8')).表示の行.join('\n'));
} catch {
  console.error('理由: 出力.json を読めない\nユーザーが次にすること: step 3-1 からやり直す');
  process.exit(5);
}
