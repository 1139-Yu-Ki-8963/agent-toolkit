#!/usr/bin/env node
// 目的: tool.js が、.tools/node_modules の道具(mustache、parse5、es-module-lexer)を読めることと、ない道具の名前で「道具がない: <名前>(<パス>)」の Error を投げることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: scripts/tool.js、<スキルのフォルダ>/.tools/node_modules の道具
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 使い方: node --test scripts/tests/tool.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { SKILL_DIR, TOOLS_DIR, toolPath, tool, parse5, lexer } = require('../tool.js');

test('道具の置き場は、スキルのフォルダの .tools/node_modules とする', () => {
  assert.equal(SKILL_DIR, path.resolve(__dirname, '..', '..'));
  assert.equal(TOOLS_DIR, path.join(SKILL_DIR, '.tools', 'node_modules'));
  assert.equal(toolPath('ajv'), path.join(TOOLS_DIR, 'ajv'));
});

test('tool は、CommonJS の道具(mustache)を同期で読む', () => {
  assert.equal(tool('mustache').render('{{a}}', { a: '値' }), '値');
});

test('tool は、ない道具の名前とパスを挙げた Error を投げる', () => {
  assert.throws(() => tool('no-such-tool'), (e) => e instanceof Error && e.message.startsWith('道具がない: no-such-tool(' + toolPath('no-such-tool') + ':'));
});

test('parse5 は、ESM の parse5 を動的 import で読み、HTML を読める', async () => {
  const p5 = await parse5();
  const doc = p5.parse('<p>架空</p>');
  assert.equal(doc.nodeName, '#document');
});

test('lexer は、init を済ませた es-module-lexer を返し、import の文を読める', async () => {
  const m = await lexer();
  const [imports] = m.parse('import x from "./a.js";');
  assert.equal(imports.length, 1);
  // 2 回目の呼び出しでも、同じく読めることを見るため。
  assert.equal((await lexer()).parse('export const a = 1;')[1].length, 1);
});
