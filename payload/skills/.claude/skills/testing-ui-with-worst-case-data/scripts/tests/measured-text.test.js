#!/usr/bin/env node
// 目的: measured-text.js が、崩れの種類ごとの本来の表示の言い回しの候補、題の頭と本来の表示の頭、題と本来の表示の組み立て、測った事実から書く実際の表示の文を、決まった形で返すことを確かめる。
// 引数: なし
// 読むもの: ../measured-text.js
// 書くもの: なし
// 終了コード: node --test が決める
// 使い方: node --test measured-text.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { FORMS, formsOf, FIX_WORDS, titleHeadOf, expectedHeadOf, assembleTitle, assembleExpected, actualOf } = require('../measured-text.js');

test('崩れの種類ごとの言い回しの候補は、句点で終わらない空でない文の一覧で、変えても元が変わらない', () => {
  for (const kind of Object.keys(FORMS)) {
    const c = formsOf(kind);
    assert.ok(c.length >= 1 && c.every(s => typeof s === 'string' && s.length > 0 && !s.endsWith('。')));
    c.push('x');
    assert.ok(!formsOf(kind).includes('x'));
  }
});

test('知らない種類は、既定の候補を返す', () => {
  assert.deepStrictEqual(formsOf('知らない種類'), ['崩れずに、全文が読める']);
});

test('題の頭は、画面の文字による呼び名をかぎかっこで引き、呼び名がないときは崩れが出た所の名前にする。本来の表示の頭は、題の頭に「は、」を続ける', () => {
  assert.strictEqual(titleHeadOf({ label: '会社名' }, 'td.name'), '「会社名」');
  assert.strictEqual(titleHeadOf({ label: null }, 'td.name'), 'td.name');
  assert.strictEqual(expectedHeadOf('「会社名」'), '「会社名」は、');
});

test('題は「<titleHead>、<trouble>」、本来の表示は「<expectedHead><言い回し>。」で組み立てる', () => {
  assert.strictEqual(assembleTitle('「会社名」', '長い名前が切れる'), '「会社名」、長い名前が切れる');
  assert.strictEqual(assembleExpected('「会社名」は、', '全文が出る'), '「会社名」は、全文が出る。');
});

test('測った向きを直す語は、横と縦に分かれる', () => {
  assert.ok(FIX_WORDS['横'].includes('width') && FIX_WORDS['横'].includes('折り返'));
  assert.ok(FIX_WORDS['縦'].includes('height') && FIX_WORDS['縦'].includes('行数'));
});

test('測った事実がないときは、実際の表示の文を空にする', () => {
  assert.strictEqual(actualOf({}), '');
  assert.strictEqual(actualOf(null), '');
});

test('実際の表示は、向きと量、箱の大きさ、隠れた文字の全文と見えている所の組を、この順に並べる', () => {
  const fix = { kind: '切れる', stateLabel: '点検用のデータ', conditionLabel: 'ふだんの幅', measured: { label: '会社名', direction: '横', x: 40, y: 0, box: { w: 120, h: 24 }, hidden: [{ full: '株式会社ABC', visible: '株式会' }, { full: '本店', visible: '' }] } };
  assert.strictEqual(actualOf(fix), '点検用のデータの画面(ふだんの幅)で、横に 40px 切れる、箱の大きさは幅 120px、高さ 24px、隠れた文字は、全文「株式会社ABC」のうち、見えているのは「株式会」、全文「本店」のうち、見えているのはなし。');
  const v = { kind: '切れる', stateLabel: '点検用のデータ', conditionLabel: '幅 320px', measured: { label: null, direction: '縦', x: 0, y: 18, box: null, hidden: [] } };
  assert.strictEqual(actualOf(v), '点検用のデータの画面(幅 320px)で、縦に 18px 切れる。');
  const o = { kind: '重なる', stateLabel: 'ふだんのデータ', conditionLabel: 'ふだんの幅', measured: { label: null, direction: null, x: 0, y: 0, box: null, hidden: [] } };
  assert.strictEqual(actualOf(o), 'ふだんのデータの画面(ふだんの幅)で、重なる。');
});
