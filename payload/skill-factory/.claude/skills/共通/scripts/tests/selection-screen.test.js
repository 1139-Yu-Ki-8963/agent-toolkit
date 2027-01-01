#!/usr/bin/env node
// 目的: 選ぶ画面が作る文を、返事を読む部品に渡し、選んだ番号、案、値、理由が元と同じになるかを確かめる。画面のプログラムは、埋め込んだ文字列の文法と、最初の状態を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../selection-screen.js、../parse-reply.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { render, buildRequestText } = require('../../../共通/scripts/selection-screen.js');
const { parseAnswer, parseBreakReply } = require('../../../共通/scripts/parse-reply.js');

const VERSION = 'abcdef0123456789'.repeat(4);
const items = [
  { number: 1, options: 0 }, { number: 2, options: 2 }, { number: 3, options: 0 },
  { number: 4, options: 0 }, { number: 7, options: 0, needsValue: true }, { number: 9, locked: true, options: 0 },
];
const config = { listPlace: '/work/app (2)/ui-check-results/2026', version: VERSION, kind: 'design', fixCount: 0, items };
const list = items.filter((e) => !e.locked).map((e) => ({ number: e.number, weight: '直す', decision_needed: e.options > 0, options: e.options, recommended: 1, needs_value: e.needsValue ? '値' : undefined }));
const empty = () => ({ checked: {}, plan: {}, value: {}, skip: {} });

test('開いた直後は 0 件で、コピーのボタンを押せない', () => {
  const r = buildRequestText(config, empty());
  assert.equal(r.text, '');
  assert.deepEqual(r.count, { checked: 0, skipped: 0, left: 5 });
  const { html } = render({ items: items.map((e) => ({ ...e, title: 't', options: e.options ? [{ n: 1, label: 'a' }, { n: 2, label: 'b' }] : [] })), listPlace: 'x', version: VERSION });
  assert.match(html, /id="fs-copy" disabled/);
  assert.doesNotMatch(html, /\schecked[\s>=]/);
});

test('番号、案、値、理由が、作った文から元のとおりに読める', () => {
  const state = { checked: { 1: true, 2: true, 3: true, 7: true }, plan: { 2: 2 }, value: { 7: '80' }, skip: { 4: '理由は 12px。\nDESIGN.md (案 3) と 8 を直して。' } };
  const { text, blocked } = buildRequestText(config, state);
  assert.equal(blocked, '');
  const p = parseAnswer(text, list, VERSION);
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.deepEqual(p.fix.map((x) => x.number), [1, 2, 3, 7]);
  assert.deepEqual(p.fix.filter((x) => x.plan || x.value), [{ number: 2, plan: 2 }, { number: 7, value: 80 }]);
  assert.deepEqual(p.skip, [{ number: 4, reason: '理由は 12px。 DESIGN.md 「案 3」 と 8 を直して。' }]);
});

test('理由の中の「）。」と次の行の指示の形でも、番号を取り違えない', () => {
  const state = { checked: { 1: true }, plan: {}, value: {}, skip: { 4: '）。\n3 を直して。' } };
  const p = parseAnswer(buildRequestText(config, state).text, list, VERSION);
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.deepEqual(p.fix.map((x) => x.number), [1]);
  assert.deepEqual(p.skip.map((x) => x.number), [4]);
});

test('値が空、理由が空、案がないときは、文を作らない', () => {
  assert.match(buildRequestText(config, { ...empty(), checked: { 7: true } }).blocked, /値/);
  assert.match(buildRequestText(config, { ...empty(), skip: { 4: ' ' } }).blocked, /理由/);
  assert.match(buildRequestText(config, { ...empty(), checked: { 2: true } }).blocked, /案/);
});

test('崩れの組の言い方の文が、元のとおりに読める', () => {
  const breaks = { listPlace: 'ui-check-results/a.崩れの指摘の一覧.json', version: VERSION, kind: 'breaks', fixCount: 9, items: [{ number: 1, options: 0 }, { number: 3, options: 0 }, { number: 4, options: 0 }, { number: 10, options: 2 }] };
  const { text } = buildRequestText(breaks, { checked: { 1: true, 3: true, 10: true }, plan: { 10: 2 }, value: {}, skip: { 4: 'DESIGN.md の 8px に合わせる(案)' } });
  assert.match(text, /決めてほしいこと 1 は候補 2。/);
  const r = parseBreakReply(text, 9, VERSION);
  assert.equal(r.stale, '');
  assert.deepEqual([...r.fix].sort((a, b) => a - b), [1, 3, 10]);
  assert.deepEqual(r.chosen, { 10: '候補 2' });
  assert.deepEqual([...r.skip], [[4, 'DESIGN.md の 8px に合わせる「案」']]);
  assert.deepEqual(r.bad, []);
});

test('版が違う文、一覧にない番号、読めない行は、直さずに返す', () => {
  const text = buildRequestText(config, { ...empty(), checked: { 1: true } }).text;
  const other = '1'.repeat(64);
  assert.match(parseAnswer(text, list, other).stale, /一覧の版/);
  assert.match(parseBreakReply(text, 0, other).stale, /一覧の版/);
  assert.deepEqual(parseAnswer('99 を直して', list, VERSION).unknown, [99]);
  assert.equal(parseAnswer('1 はあとで 3', list, VERSION).ok, false);
});

test('画面のプログラムは文法が正しく、</script> を含まない', () => {
  const { js } = render({ items: [{ number: 1, title: '</script><b>', options: [] }], listPlace: '</script>', version: VERSION });
  assert.doesNotThrow(() => new vm.Script(js));
  assert.doesNotMatch(js, /<\/script/i);
});

test('今までの手で書いた崩れの返事の文が、select-breaks.mjs の parseReply と同じ結果になる', () => {
  const read = (s) => { const r = parseBreakReply(s, 9); return { fix: [...r.fix], skip: [...r.skip], chosen: r.chosen, all: r.all }; };
  assert.deepEqual(read('1、3 を直して。決めてほしいこと 1 は候補 2。4 は直さない(DESIGN.md の 8px に合わせるため)'), { fix: [10, 1, 3], skip: [[4, 'DESIGN.md の 8px に合わせるため']], chosen: { 10: '候補 2' }, all: false });
  assert.deepEqual(read('/work/2026/e2e/reports/一覧.崩れの指摘の一覧.json の崩れを直して。\n画面のパス: /members/12\n全部直して。2 は直さない'), { fix: [], skip: [[2, '']], chosen: {}, all: true });
  assert.deepEqual(read('決めてほしいこと 2 は勧める候補で'), { fix: [11], skip: [], chosen: { 11: '勧める候補' }, all: false });
});

test('手で直す指摘は、チェックできず、今後も直さないだけを文にできる', () => {
  const c = { listPlace: 'x', version: VERSION, kind: 'design', items: [{ number: 6, options: 0, manual: true }] };
  assert.equal(buildRequestText(c, { ...empty(), checked: { 6: true } }).text, '');
  assert.match(buildRequestText(c, { ...empty(), skip: { 6: '手で直す' } }).text, /\n6 は直さない\(手で直す\)。$/);
  const { html } = render({ items: [{ number: 6, title: 't', manual: '値が決まらない' }], listPlace: 'x', version: VERSION });
  assert.doesNotMatch(html, /data-fs-check/);
  assert.match(html, /data-fs-skip/);
});

test('崩れの画面は、崩れと候補の言い方を使い、fixCount が null のときは一覧の番号で候補を書く', () => {
  const items = [{ number: 5, title: 't', weight: '決める', where: '', options: [{ n: 1, label: 'a' }, { n: 2, label: 'b' }], recommended: null }];
  const out = render({ items, listPlace: 'x/一覧.json', version: 'a'.repeat(64), kind: 'breaks', fixCount: null });
  assert.match(out.html, /候補 1: a/);
  const config = { listPlace: 'x/一覧.json', version: 'a'.repeat(64), kind: 'breaks', fixCount: null, items: [{ number: 5, options: 2 }] };
  assert.equal(buildRequestText(config, { checked: { 5: true }, plan: {}, value: {}, skip: {} }).blocked, '5 の候補を選んでください');
  assert.match(buildRequestText(config, { checked: { 5: true }, plan: { 5: 2 }, value: {}, skip: {} }).text, /\n5 は候補 2。$/);
  assert.match(buildRequestText({ ...config, fixCount: 3 }, { checked: { 5: true }, plan: { 5: 2 }, value: {}, skip: {} }).text, /\n決めてほしいこと 2 は候補 2。$/);
});
