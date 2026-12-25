#!/usr/bin/env node
// 目的: record-screens.mjs が書いた 出力.json と、前の記録.json か 結果.json とレポートがあり、形のファイルに合うかを確かめて、後の step が使う値を出す。
// 引数: "<一時フォルダ>"
// 読むもの: <一時フォルダ>/出力.json、証跡のフォルダの前の記録.json、後のフォルダの結果.json と作業の前後のレポート.html、references/ の形のファイル
// 書くもの: なし
// 終了コード: 0 は合う。2 は引数の誤り。5 はファイルがないか、形に合わない
import fs from 'node:fs';
import path from 'node:path';
import { Stop, checkShape, readJson } from './screen-lib.mjs';

try {
  const tmp = process.argv[2];
  if (!tmp) throw new Stop('引数の一時フォルダがない', 'node check-written.mjs "<一時フォルダ>" の形で実行する', 2);
  const outFile = path.join(tmp, '出力.json');
  const out = readJson(outFile, '出力の値');
  checkShape('出力', outFile);
  if (out.後のフォルダ) {
    checkShape('結果', path.join(out.後のフォルダ, '結果.json'));
    if (!fs.existsSync(path.join(out.後のフォルダ, '作業の前後のレポート.html'))) throw new Stop('レポートがない', 'step 3-1 からやり直す');
  } else checkShape('前の記録', path.join(out.証跡のフォルダ, '前の記録.json'));
  console.log(JSON.stringify({ アプリのリポジトリ: out.アプリのリポジトリ, 証跡のフォルダ: out.証跡のフォルダ, 後のフォルダ: out.後のフォルダ ?? `${out.証跡のフォルダ}/後なし` }));
} catch (e) {
  console.error(`理由: ${e.message}`);
  console.error(`ユーザーが次にすること: ${e.next ?? 'step 3-1 からやり直す'}`);
  process.exit(e.code === 2 ? 2 : 5);
}
