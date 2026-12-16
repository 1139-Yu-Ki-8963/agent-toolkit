#!/usr/bin/env node
// 目的: CommonJS のスクリプト(make-db-tests.js、read-target.js、texts-for-user.js)が、e2e/ の置き場のパスを、字のまま書かずに、assets/e2e-layout.json の定義から取るための関数 e2ePath を置く。e2e-layout.mjs の e2ePath と同じ置き換えをする(e2e-layout.mjs は ESM なので、CommonJS から import できない)。
// 引数: なし(ほかのスクリプトが require で読む)
// 読むもの: このスクリプトの 1 つ上のフォルダの assets/e2e-layout.json
// 書くもの: なし
// 終了コード: なし(ライブラリ。定義にない置き場のときは Error を投げる)
// 使い方: const { e2ePath } = require('./e2e-path.js'); e2ePath(kitDir, 'screens/<画面>/adapter.ts', { 画面: '会員' })
// 入力: e2e のフォルダのパス、定義の places の path と同じ字の置き場、山かっこの値。出力: e2e のフォルダの下のパス(末尾が /** の置き場は、フォルダのパスで、末尾に / が付く)。
'use strict';
const path = require('path');
const layout = require('../assets/e2e-layout.json');

function e2ePath(e2eDir, pattern, values = {}) {
  if (!layout.places.some((p) => p.path === pattern)) throw new Error(`置き場 ${pattern} が assets/e2e-layout.json にない。定義の places の path を使ってください。`);
  // 末尾の「/**」は「その下のすべて」の印なので、フォルダのパスにする。
  const rel = pattern.replace(/\/\*\*$/, '/').replace(/<([^<>]+)>/g, (m, name) => {
    if (!(name in values)) throw new Error(`置き場 ${pattern} の <${name}> の値がない。${name} の値を追加してください。`);
    return values[name];
  });
  return path.join(e2eDir, rel);
}

module.exports = { e2ePath };
