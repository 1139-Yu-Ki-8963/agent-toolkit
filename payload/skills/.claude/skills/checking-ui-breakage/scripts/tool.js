#!/usr/bin/env node
// 目的: スキルの道具(.tools/node_modules に固定の版で入れた ajv、mustache、parse5、es-module-lexer、playwright)を読む関数を置く。
// 引数: なし(ほかのスクリプトが require で読む)
// 読むもの: <SKILL.md があるフォルダの実体>/.tools/node_modules の道具
// 書くもの: なし
// 終了コード: なし(ライブラリ。道具がないときは Error を投げる)
// 使い方: const { tool, parse5, lexer } = require('./tool.js');
//   tool('ajv') は CommonJS の道具を同期で読む(ajv、mustache、playwright)。
//   await parse5() は ESM の parse5 を動的 import で読み、await lexer() は es-module-lexer を読んで init を済ませた上で { parse } を返す。
// 入力: 道具の名前。出力: 道具のモジュール。道具がないときは、「道具がない: <名前>(<パス>)」の Error を投げる。
// 終了コード: なし(ライブラリ)。
// 入れた版の型の定義を読んだ結果: parse5 8.1.1 は "type": "module" で exports の default が ./dist/index.js だけなので、動的 import で読む(require の道は使わない)。
//   es-module-lexer 3.0.5 は exports の require が ./dist/lexer.cjs で、`init(): Promise<void>` を待ってから `parse(source)` を呼ぶ(戻り値は [imports, exports, facade, hasModuleSyntax])。
//   ajv 8.20.0 は module.exports が Ajv のクラス(.default も同じ)。mustache 4.2.0 は module.exports が { render, ... }。
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');

const SKILL_DIR = path.resolve(__dirname, '..');
const TOOLS_DIR = path.join(SKILL_DIR, '.tools', 'node_modules');

function toolPath(name) { return path.join(TOOLS_DIR, name); }

function tool(name) {
  try { return require(toolPath(name)); }
  catch (e) { throw new Error('道具がない: ' + name + '(' + toolPath(name) + ': ' + e.message.split('\n')[0] + ')'); }
}

async function parse5() {
  try { return await import(pathToFileURL(path.join(toolPath('parse5'), 'dist', 'index.js')).href); }
  catch (e) { throw new Error('道具がない: parse5(' + toolPath('parse5') + ': ' + e.message.split('\n')[0] + ')'); }
}

let lexerReady;
async function lexer() {
  const m = tool('es-module-lexer');
  if (!lexerReady) lexerReady = m.init;
  await lexerReady;
  return m;
}

module.exports = { SKILL_DIR, TOOLS_DIR, toolPath, tool, parse5, lexer };
