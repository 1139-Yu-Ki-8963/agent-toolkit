#!/usr/bin/env node
// 目的: front-matter.mjs が、front matter の葉を既にある行を変えずに追加するか置き換え、キーの塊を消し、本文を節と規則の塊に分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の front-matter.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendToBlock, childKeys, getLeaf, omittedSections, removeKey, setLeaf, splitBlocks, splitDocument, splitSections, yamlValue } from '../front-matter.mjs';

const front = () => ['version: alpha', 'colors:', '  primary: "#000000"', 'typography:', '  body:', '    fontSize: 16px', 'components:', '  b:', '    x: 1'];

test('葉を追加すると、親の塊の終わりに、既にある行を変えずに置く', () => {
  const f = front();
  assert.equal(setLeaf(f, ['colors', 'text'], '#111111'), 'added');
  assert.deepEqual(f.slice(1, 4), ['colors:', '  primary: "#000000"', '  text: "#111111"']);
  assert.equal(setLeaf(f, ['rounded', 'sm'], '4px'), 'added');
  assert.deepEqual(f.slice(-2), ['rounded:', '  sm: 4px']);
  assert.equal(setLeaf(f, ['typography', 'h1', 'fontSize'], '20px'), 'added');
  assert.equal(getLeaf(f, ['typography', 'h1', 'fontSize']), '20px');
});

test('既にある葉は、置き換えを求めたときだけ置き換える', () => {
  const f = front();
  assert.equal(setLeaf(f, ['colors', 'primary'], '#222222'), 'kept');
  assert.equal(getLeaf(f, ['colors', 'primary']), '#000000');
  assert.equal(setLeaf(f, ['colors', 'primary'], '#222222', true), 'replaced');
  assert.equal(f[2], '  primary: "#222222"');
  assert.equal(setLeaf(f, ['colors', 'primary'], '#222222', true), 'kept');
});

test('キーの塊を消し、子のキーと omitted の項目を読む', () => {
  const f = front();
  assert.deepEqual(childKeys(f, []), ['version', 'colors', 'typography', 'components']);
  assert.deepEqual(childKeys(f, ['typography']), ['body']);
  assert.equal(removeKey(f, ['typography']), true);
  assert.equal(removeKey(f, ['typography']), false);
  appendToBlock(f, 'omitted', ['  - section: rounded', '    reason: ルールの文書に値がない']);
  assert.deepEqual(omittedSections(f), ['rounded']);
});

test('値の書き方は、色と記号を持つ文字を二重引用符で囲み、数と大きさはそのまま書く', () => {
  assert.equal(yamlValue('#112233'), '"#112233"');
  assert.equal(yamlValue('{colors.primary}'), '"{colors.primary}"');
  assert.equal(yamlValue('16px'), '16px');
  assert.equal(yamlValue('1.5'), '1.5');
  assert.equal(yamlValue('Example Sans'), 'Example Sans');
  assert.equal(yamlValue('"Example", sans-serif'), '"\\"Example\\", sans-serif"');
});

test('文章を front matter と本文に分け、本文を節と規則の塊に分ける(コードブロックの中の見出しは分けない)', () => {
  const d = splitDocument('---\na: 1\n---\n\n# 題\n\n## A\n\n### X-01: 規則\n- 行\n\n```\n## 偽の見出し\n```\n\n## B\n');
  assert.deepEqual(d.front, ['a: 1']);
  const s = splitSections(d.body);
  assert.deepEqual(s.sections.map((x) => x.title), ['A', 'B']);
  const b = splitBlocks(s.sections[0].lines);
  assert.equal(b.blocks.length, 1);
  assert.equal(b.blocks[0].heading, '### X-01: 規則');
  assert.equal(splitDocument('# 題\n').front, null);
});
