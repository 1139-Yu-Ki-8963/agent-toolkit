#!/usr/bin/env node
// 目的: decide-majority.mjs が、2 人以上の判定で決め、対象の外の指摘を合わせ、形の違う返り値で止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixed, judge } from './steps.mjs';

test('3 人のうち 2 人以上が「違反」とした指摘だけを「違反」にする', (t) => {
  const p = fixed(t);
  const majority = JSON.parse(p.read('多数の判定.json')).多数の判定;
  assert.deepEqual(majority.map((m) => m.判定), ['違反', '違反', '違反', '対象の外', '違反でない']);
  assert.equal(majority[0].理由, '主語がない／主語がない／主語がない');
});

test('指摘の番号が抜けた返り値と、決めた語でない判定で止まる', (t) => {
  const p = fixed(t);
  p.put('判定者の返り値-2.md', judge([['1', '違反', '主語がない']]));
  p.no(1, '判定者の返り値-2.md', 'decide-majority.mjs', p.tmp);
  p.put('判定者の返り値-2.md', judge(['1', '2', '3', '5'].map((n) => [n, 'たぶん違反', '主語がない'])));
  p.no(1, '判定者の返り値-2.md', 'decide-majority.mjs', p.tmp);
});
