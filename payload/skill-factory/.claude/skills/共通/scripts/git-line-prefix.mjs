#!/usr/bin/env node
// 目的: git rev-parse --show-prefix の出力から、git の除外のファイルの行の前に付ける字を作る。inspect-target.mjs と prepare-e2e-workspace.mjs が呼ぶ
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
// 2 つ以上の step が使う理由: 引数の違い

// 1 つ目の正規表現は、git の出力の末尾の改行だけを除き、フォルダの名前の末尾の空白は残す。2 つ目はフォルダの名前の *、?、[、\ に、3 つ目は先頭の # と ! に、\ を付けて、git に記号でなく字のまま読ませる
export const gitLinePrefix = (stdout) => stdout.replace(/\r?\n$/, '').replace(/[\\*?[]/g, '\\$&').replace(/^[#!]/, '\\$&');
