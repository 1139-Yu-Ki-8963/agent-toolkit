#!/usr/bin/env node
// 目的: build-design-md.mjs が、前の版の形の DESIGN.md(sources、radii、配列の spacing、typography の font-family と sizes、本文の色などの見出しと規則の頭の語)を、今の形に移し、移した組を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-design-md.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../build-design-md.mjs';

const OLD = `---
sources:
  - id: S1
    title: 色
    location: docs/color.md
    version: aaaa
radii: [4, 8]
spacing:
  - 4
  - 8
typography:
  font-family: Example Sans
  sizes: [12, 16]
colors:
  primary: "#0017C1"
---

## 色

### 色-01: 本文の色
- 出典: S1 「文」

## 部品
`;

test('front matter の前の版のキーを、今の形のキーに移す', () => {
  const r = migrate(OLD);
  assert.match(r.text, /\nrounded:\n  sm: 4px\n  md: 8px\n/);
  assert.match(r.text, /\nspacing:\n  sm: 4px\n  md: 8px\n/);
  assert.match(r.text, /\ntypography:\n  label-sm:\n    fontFamily: Example Sans\n    fontSize: 12px\n  body-md:\n    fontFamily: Example Sans\n    fontSize: 16px\n/);
  assert.match(r.text, /colors:\n {2}primary: "#0017C1"/);
  assert.doesNotMatch(r.text, /^(sources|radii):/m);
});

test('本文の見出しと規則の頭の語を移し、sources の行を ## Sources に移す', () => {
  const r = migrate(OLD);
  assert.match(r.text, /\n## Colors\n\n### Colors-01: 本文の色\n/);
  assert.match(r.text, /\n## Components\n/);
  assert.match(r.text, /\n## Sources\n\n- S1: 色\(場所: docs\/color.md、version: aaaa\)\n/);
  assert.ok(r.pairs.includes('radii → rounded'));
  assert.ok(r.pairs.includes('## 色 → ## Colors'));
});
