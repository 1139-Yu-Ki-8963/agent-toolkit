#!/usr/bin/env node
// 目的: テストが、行の表の 2 つの決まり(決まり/まとめ.sql/extract-rows.sql、決まり/まとめ.sql/check-rows.sql)を、一時フォルダと部分の番号を渡して流す引数(scripts/ からの道と引数)を作る
// 引数: なし(import して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
export const rowsArgs = (name, dir, n, work) => ['../../共通/scripts/shared/書き出す.mjs', name, '--事実', 'places-to-headings.mjs', `一時:=${dir}`, `部分:=${n}`, ...(work === undefined ? [] : [`作業:=${work}`])];
