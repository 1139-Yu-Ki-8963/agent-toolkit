#!/usr/bin/env node
// 目的: measure-breaks.js が、崩れの種類ごとの本来の表示の言い回しの候補、崩れの向きの名前(切れるは右、下、右と下、枠の外に出るは横、縦、横と縦)、題の頭と本来の表示の頭、測った事実から書く実際の表示の文を、決まった形で返すことを確かめる。題と本来の表示の組み立ては、check-report.test.js が確かめる。
// 引数: なし
// 読むもの: ../measure-breaks.js
// 書くもの: なし
// 終了コード: node --test が決める
// 使い方: node --test measure-breaks-text.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { FORMS, formsOf, directionOf, titleHeadOf, expectedHeadOf, measuredActualOf: actualOf } = require('../measure-breaks.js');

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

test('崩れの向きは、切れるでは右、下、右と下、枠の外に出るでは横、縦、横と縦にし、この 2 つの種類では null にしない', () => {
  assert.deepStrictEqual([directionOf('切れる', 40, 0), directionOf('切れる', 0, 18), directionOf('切れる', 40, 18), directionOf('切れる', 0, 0)], ['右', '下', '右と下', '右']);
  assert.deepStrictEqual([directionOf('枠の外に出る', 8, 0), directionOf('枠の外に出る', 0, 5), directionOf('枠の外に出る', 8, 5), directionOf('枠の外に出る', 0, 0)], ['横', '縦', '横と縦', '横']);
  assert.deepStrictEqual([directionOf('画面の外に出る', 3, 0), directionOf('つぶれる', 3, 0), directionOf('重なる', 3, 3)], ['横', '横', null]);
});

test('題の頭は、画面の文字による呼び名をかぎかっこで引き、呼び名がないときは崩れが出た所の名前にする。本来の表示の頭は、題の頭に「は、」を続ける', () => {
  assert.strictEqual(titleHeadOf({ label: '会社名' }, 'td.name'), '「会社名」');
  assert.strictEqual(titleHeadOf({ label: null }, 'td.name'), 'td.name');
  assert.strictEqual(expectedHeadOf('「会社名」'), '「会社名」は、');
});

test('測った事実がないときは、実際の表示の文を空にする', () => {
  assert.strictEqual(actualOf({}), '');
  assert.strictEqual(actualOf(null), '');
});

test('実際の表示は、向きと量、箱の大きさ、隠れた文字の全文と見えている所の組を、この順に並べる', () => {
  const fix = { kind: '切れる', stateLabel: '点検用のデータ', conditionLabel: 'ふだんの幅', measured: { label: '会社名', direction: '右', x: 40, y: 0, box: { w: 120, h: 24 }, hidden: [{ full: '株式会社ABC', visible: '株式会' }, { full: '本店', visible: '' }] } };
  assert.strictEqual(actualOf(fix), '点検用のデータの画面(ふだんの幅)で、右に 40px 切れる、箱の大きさは幅 120px、高さ 24px、隠れた文字は、全文「株式会社ABC」のうち、見えているのは「株式会」、全文「本店」のうち、見えているのはなし。');
  const v = { kind: '切れる', stateLabel: '点検用のデータ', conditionLabel: '幅 320px', measured: { label: null, direction: '下', x: 0, y: 18, box: null, hidden: [] } };
  assert.strictEqual(actualOf(v), '点検用のデータの画面(幅 320px)で、下に 18px 切れる。');
  const both = { kind: '切れる', stateLabel: '点検用のデータ', conditionLabel: '幅 320px', measured: { label: null, direction: '右と下', x: 6, y: 18, box: null, hidden: [] } };
  assert.strictEqual(actualOf(both), '点検用のデータの画面(幅 320px)で、右に 6px、下に 18px 切れる。');
  const frame = { kind: '枠の外に出る', stateLabel: '点検用のデータ', conditionLabel: 'ふだんの幅', measured: { label: null, direction: '横と縦', x: 8, y: 5, box: null, hidden: [] } };
  assert.strictEqual(actualOf(frame), '点検用のデータの画面(ふだんの幅)で、横に 8px、縦に 5px はみ出す。');
  const o = { kind: '重なる', stateLabel: 'ふだんのデータ', conditionLabel: 'ふだんの幅', measured: { label: null, direction: null, x: 0, y: 0, box: null, hidden: [] } };
  assert.strictEqual(actualOf(o), 'ふだんのデータの画面(ふだんの幅)で、重なる。');
});
