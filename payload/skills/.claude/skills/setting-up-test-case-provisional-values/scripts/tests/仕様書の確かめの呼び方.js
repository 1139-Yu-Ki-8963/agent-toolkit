#!/usr/bin/env node
// 目的: テスト仕様書の HTML の確かめ(決まり/まとめ.sql/仕様書の確かめ.sql と、ブラウザで測る事実のプログラム)の呼び方を、テストで 1 つにそろえる。戻り値は node に渡す引数の並び
// 引数: なし(ほかのテストが読む)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(ほかのテストが読む)
'use strict';
const path = require('path');
const scripts = path.join(__dirname, '..');
module.exports = (json, html, shots) => [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/仕様書の確かめ.sql', '--事実', '../../共通/scripts/仕様書をブラウザで測る.js', ...(json ? ['元=' + json] : []), ...(html ? ['画面:=' + html] : []), ...(shots ? ['画像:=' + shots] : [])];
