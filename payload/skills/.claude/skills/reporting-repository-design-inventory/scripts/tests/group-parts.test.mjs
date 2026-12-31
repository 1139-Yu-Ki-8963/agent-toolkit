#!/usr/bin/env node
// 目的: group-parts.mjs が、組、決まらない組の保留、部品のまとまりを決め、部品の作りの名前を分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の group-parts.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupParts, parsePartName } from '../group-parts.mjs';

const part = (id, タグ, クラス, extra = {}) => ({ id, タグ, 種類の属性: null, クラス, 回数: 1, 出現: [{ ファイル: 'a.html', 行: 1, 引用: `<${タグ}>` }], ...extra });

test('一方のクラスをもう一方がすべて持つ部品は「はい」でつなぎ、一部だけ同じ部品は「決まらない」で保留にする', () => {
  const g = groupParts([part('C001', 'div', ['box', 'row', 'wide']), part('C002', 'div', ['box', 'row', 'tall']), part('C003', 'div', ['box', 'row']), part('C004', 'span', ['note'])]);
  assert.deepEqual(g.組.map((p) => `${p.部品.join('-')}:${p.答え}`), ['C001-C002:決まらない', 'C001-C003:はい', 'C002-C003:はい']);
  assert.equal(g.保留.length, 1);
  assert.equal(g.保留[0].何が, 'div.box.row.wide と div.box.row.tall');
  assert.deepEqual(g.部品のまとまり.map((x) => x.変種.join()), ['C001,C002,C003', 'C004']);
  assert.deepEqual(g.部品のまとまり.map((x) => x.id), ['G001', 'G002']);
});

test('部品の仕組みのタグが同じ部品は、種類の属性かクラスが違っても「はい」でつなぐ', () => {
  const g = groupParts([part('C001', 'x-a', [], { 仕組みのタグ: true, 種類の属性: 'text' }), part('C002', 'x-a', ['wide'], { 仕組みのタグ: true })]);
  assert.equal(g.組[0].答え, 'はい');
  assert.equal(g.部品のまとまり.length, 1);
});

test('部品の作りの名前を、タグ、種類の属性、クラスに分け、形が違う名前は null にする', () => {
  assert.deepEqual(parsePartName('x-widget[type=text].wide.big'), { タグ: 'x-widget', 種類の属性: 'text', クラス: ['big', 'wide'] });
  assert.deepEqual(parsePartName('div'), { タグ: 'div', 種類の属性: null, クラス: [] });
  assert.equal(parsePartName('.btn'), null);
  assert.equal(parsePartName('div[kind=a]'), null);
});
