#!/usr/bin/env node
// 目的: build-design-md.mjs が、DESIGN.md の形(前の版の形、front matter のトークンの形、文章の形)と、出典の一覧を読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-design-md.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formOf, sourcesOf } from '../build-design-md.mjs';

test('形を見分ける', () => {
  assert.equal(formOf('---\nversion: alpha\ncolors:\n  primary: "#000000"\n---\n\n# x\n'), 'front matter のトークンの形');
  assert.equal(formOf('# デザイン\n\n## 色\n\n文\n'), '前の版の形');
  assert.equal(formOf('---\nradii: [4, 8]\n---\n'), '前の版の形');
  assert.equal(formOf('---\nversion: alpha\nspacing:\n  - 4\n  - 8\n---\n'), '前の版の形');
  assert.equal(formOf('---\ncolors:\n  primary: "#000000"\n---\n\n### 色-01: x\n'), '前の版の形');
  // 名前が font-family のトークンの下に値が並ぶ形は、今の形。前の版の形は、font-family が値を直接持つ
  assert.equal(formOf('---\nversion: alpha\ntypography:\n  font-family:\n    fontFamily: Example Sans\n  body-md:\n    fontSize: 15px\n---\n'), 'front matter のトークンの形');
  assert.equal(formOf('---\ntypography:\n  font-family: Example Sans\n---\n'), '前の版の形');
  assert.equal(formOf('# デザインの決まり\n\n文だけ。\n'), '文章の形');
  assert.equal(formOf('---\n---\n\n文\n'), '文章の形');
});

test('今の形の出典は、本文の章 Sources の行から読む', () => {
  const text = '---\nversion: alpha\n---\n\n## Colors\n\n- S9: 章の外の行(場所: x、version: y)\n\n## Sources\n\n- S1: 色(場所: docs/color.md、version: v1)\n- S3: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.json、version: v3)\n';
  assert.deepEqual(sourcesOf(text, 'front matter のトークンの形'), [{ id: 'S1', title: '色', location: 'docs/color.md', version: 'v1' }, { id: 'S3', title: 'DESIGN.mdの決定の記録', location: 'DESIGN.mdの決定の記録.json', version: 'v3' }]);
});

test('前の版の形の出典は、front matter の sources から読む', () => {
  const old = '---\nsources:\n  - id: S1\n    title: 昔の色\n    location: docs/color.md\n    version: "v9"\nradii: [4]\n---\n\n## 色\n';
  assert.deepEqual(sourcesOf(old, '前の版の形'), [{ id: 'S1', title: '昔の色', location: 'docs/color.md', version: 'v9' }]);
});
