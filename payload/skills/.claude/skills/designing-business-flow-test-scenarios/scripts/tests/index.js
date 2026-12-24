#!/usr/bin/env node
// 目的: 「node --test scripts/tests/」で全部のテストが走るようにする。フォルダを引数に受けない版の Node は、フォルダの index.js を実行するので、このフォルダのテストのファイルを全部読み込む
// 引数: なし
// 読むもの: このフォルダの *.test.mjs と *.test.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
// テストの部品(名前に .test. が無いファイル)を除き、どの PC でも同じ順で流す
for (const name of fs.readdirSync(__dirname).filter((f) => /\.test\.m?js$/.test(f)).sort()) import(pathToFileURL(path.join(__dirname, name)).href);
