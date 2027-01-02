#!/usr/bin/env node
// 目的: lib-scenarios.mjs が、コードブロックの中の「## 」の行で章を区切らないこと(逆引用符 4 つで開いたブロックと、閉じないブロックを含む)、表のセルを \| で区切らないこと、シナリオの種類と実施する範囲と流すかの決め方を、リファレンスにあった決まりのとおりに返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の lib-scenarios.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitChapters, readTable, kindOf, rangeOf, decide, joinList } from '../lib-scenarios.mjs';

test('コードブロックの中の「## 」の行は、章の見出しにしない', () => {
  const lines = ['# 題', '## A', '````markdown', '```', '## 中', '```', '````', '## B', '```', '## 閉じない'];
  const { chapters } = splitChapters(lines);
  assert.deepEqual(chapters.map((c) => [c.title, c.start, c.end]), [['A', 1, 7], ['B', 7, 10]]);
});

test('表のセルは、前に \\ のない | だけで区切り、\\| をそのまま残す', () => {
  const lines = ['## T', '', '| 番号 | 文 |', '|---|---|', '| 1 | a \\| b |', '', '| 別 |'];
  const { marked, chapters } = splitChapters(lines);
  assert.deepEqual(readTable(marked, chapters[0]), [{ 番号: '1', 文: 'a \\| b' }]);
});

test('シナリオの種類と実施する範囲', () => {
  const s = (cases, end, n) => ({ 含むケース: cases, 終わり方: end, 実行の回数: n });
  assert.equal(kindOf(s(['3'], 'step 3-1 で中止', '2'), '3'), '正常系');
  assert.equal(kindOf(s(['4'], '最終出力まで', '1'), '3'), '最終出力まで');
  assert.equal(kindOf(s(['5'], 'step 3-1 で中止', '1'), '3'), '中止');
  assert.equal(kindOf(s(['6'], '最終出力まで', '2'), '3'), '2 回実行');
  assert.deepEqual(['正常系', '最終出力まで', '中止', '2 回実行'].map(rangeOf), ['正常系だけ', '1 回の実行で終わるすべて', '1 回の実行で終わるすべて', '全件']);
});

test('流すかと流さない理由', () => {
  const s = { 含むケース: ['4', '8'] };
  assert.deepEqual(decide(s, '1 回の実行で終わるすべて', '正常系だけ', 'すべて', '3'), { 流すか: '流さない', 流さない理由: '実施する範囲 正常系だけ に含まれていない' });
  assert.equal(decide(s, '1 回の実行で終わるすべて', '1 回の実行で終わるすべて', 'すべて', '3')['流すか'], '流す');
  assert.equal(decide(s, '全件', '1 回の実行で終わるすべて', 'すべて', '3')['流すか'], '流さない');
  assert.equal(decide(s, '全件', '全件', 'すべて', '3')['流すか'], '流す');
  assert.deepEqual(decide(s, '全件', '正常系だけ', ['8'], '3'), { 流すか: '流す', 流さない理由: 'なし' });
  assert.deepEqual(decide(s, '全件', '正常系だけ', ['9'], '3'), { 流すか: '流さない', 流さない理由: '実施するケースの番号に含まれていない' });
  assert.equal(decide({ 含むケース: ['3'] }, '正常系だけ', '正常系だけ', ['9'], '3')['流すか'], '流す');
  assert.equal(joinList([]), 'なし');
});
