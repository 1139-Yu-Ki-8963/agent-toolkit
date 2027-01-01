#!/usr/bin/env node
// 目的: choice-answer.mjs が、画面に埋めた関数で作った答えの文から、画面が集めた選択と同じ選択を作ることを、前の選択がないときと、前の選択を引き継いで初めの選択が初めの案と違うときで確かめ、変えた項目がない答えの文が、版と「確かめの印」だけを持つことと、読めない文で AnswerError になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の choice-answer.mjs、build-choices.mjs、choices.mjs、../共通/assets/skill-output-theme.js(build-choices.mjs 経由)
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { AnswerError, ANSWER_HEAD, ANSWER_TAIL, answerText, baseOf, parseAnswer, selectionFromAnswer } from '../choice-answer.mjs';
import { renderHtml } from '../build-choices.mjs';
import { applyPrevious, canonical, fnv } from '../choices.mjs';
import { addSelectionIds } from '../read-decisions.mjs';

const THEME = fs.readFileSync(new URL('../../../共通/assets/skill-output-theme.js', import.meta.url), 'utf8');
const COPY = fs.readFileSync(new URL('../../../共通/assets/ui/copy.js', import.meta.url), 'utf8');
const VERSION = 'a'.repeat(64);
const id = (head, n) => `${head}-${String(n).repeat(16)}`;
const token = (n) => ({ token: 'x', value: '#000', valueNumber: id('v', n), count: 1, place: null });
// 値の使いみち 2 件(推奨あり、推奨なし)、段 1 件、まとまり 1 件、見た目 1 件、文 2 件、食い違う組 1 件の決定の候補。
const candidates = () => ({
  values: [
    { key: 'colors.primary', description: '主の色', kind: '色', candidates: [{ id: id('v', 1), ids: [id('v', 1)], tokens: [token(1)] }, { id: id('v', 2), ids: [id('v', 2)], tokens: [token(2)] }], recommended: id('v', 1), reason: null, initial: id('v', 1), prior: [] },
    { key: 'colors.error', description: '誤りの色', kind: '色', candidates: [], recommended: null, reason: '見つからない', initial: null, prior: [] },
    { key: 'spacing', description: '余白', kind: '余白', candidates: [{ id: `${id('v', 3)}+${id('v', 4)}`, ids: [id('v', 3), id('v', 4)], tokens: [token(3), token(4)] }], recommended: null, reason: '少ない', initial: null, prior: [] },
  ],
  parts: [{ id: id('g', 1), tag: 'button', count: 3, from: '回数', note: '', variants: [{ id: id('p', 1), build: 'button.a', count: 2, files: 1, place: null }, { id: id('p', 2), build: 'button.b', count: 1, files: 1, place: null }], kinds: { [id('p', 1)]: '基本', [id('p', 2)]: '変種' } }],
  looks: [{ use: 'ボタン', std: 'button', from: '回数', initial: id('m', 1), options: [{ id: id('m', 1), build: 'button.a', count: 1, screens: ['/a'], look: {}, css: [] }] }],
  sentences: [{ key: '1:1', file: 'a.md', line: 1, text: '赤にする。', quote: '赤にする。</script>', strong: true, target: '', kind: '規則: Colors' }, { key: '1:2', file: 'a.md', line: 2, text: '青にする。', quote: '青にする。', strong: true, target: '見出し', kind: '規則: Colors' }],
  conflicts: [{ id: '1', keys: ['1:1', '1:2'], why: '色が違う' }],
  drop: [], notices: [], duplicates: [], kept: { values: [], parts: [] }, holds: [],
});

// 画面の script を架空の画面の部品で動かし、集めた選択と、ボタンを押して作った文を返す。picks は、部品の種類と名前ごとに選んだ値。
// copied は、共通のコピーの振る舞い SO.copy が返す結果(コピーできたか)。
function press(html, shown, picks = {}, copied = false) {
  // 切り替えの script を除いた、画面の script の中身だけを取り出す
  const page = html.replace(`<script>${THEME}</script>`, '').replace(`<script>${COPY}</script>`, '').match(/<script>([\s\S]*)<\/script>/)[1];
  const nodes = {};
  const element = (name) => (nodes[name] ??= { value: '', textContent: '', addEventListener(_, f) { nodes.click = f; }, focus() {}, select() {} });
  const radio = (attrs, value) => ({ getAttribute: (n) => attrs[n], querySelector: () => ({ value }), querySelectorAll: () => [] });
  const items = {
    '[data-choice]': shown.values.map((v) => radio({ 'data-choice': v.key }, picks[v.key] ?? v.initial ?? '保留')),
    '[data-part]': shown.parts.flatMap((g) => g.variants.map((v) => radio({ 'data-part': g.id, 'data-variant': v.id }, picks[v.id] ?? g.kinds[v.id]))),
    '[data-look]': shown.looks.map((l) => radio({ 'data-look': l.use }, picks[l.use] ?? l.initial ?? '使わない')),
    '[data-sentence]': shown.sentences.map((s) => ({ getAttribute: () => s.key, querySelector: (q) => (q === 'select' ? { value: picks[s.key] ?? s.initial ?? s.kind } : s.target ? null : { value: picks.target ?? '' }) })),
    '[data-conflict]': shown.conflicts.map((c) => ({ getAttribute: () => c.id, querySelector: () => (picks.conflict ? { value: picks.conflict } : null), querySelectorAll: () => c.keys.map((value) => ({ value })) })),
  };
  const document = { querySelectorAll: (q) => items[q], getElementById: element };
  const collected = vm.runInNewContext(`${page}\ncollect()`, { document, window: {}, SO: { copy: () => ({ then: (done) => done(copied) }) } });
  nodes.click();
  return { collected: JSON.parse(JSON.stringify(collected)), text: nodes.answer.value, message: nodes.msg.textContent };
}

test('画面が作った答えの文から、画面が集めた選択と同じ選択を作る', () => {
  const c = candidates();
  const picks = { 'colors.primary': id('v', 2), spacing: `${id('v', 3)}+${id('v', 4)}`, [id('p', 2)]: '使わない', ボタン: '使わない', target: '画面: 見出し', conflict: '1:1' };
  const { collected, text, message } = press(renderHtml(c, VERSION), c, picks);
  assert.deepEqual(selectionFromAnswer(text, c, VERSION), addSelectionIds(collected));
  assert.match(message, /下の欄の文を選んでコピー/, 'クリップボードに書けないときは、欄の文を選ばせる');
  assert.deepEqual(parseAnswer(text).items.map((x) => `${x.kind} ${x.key}`), ['値 colors.primary', '値 spacing', `部品 ${id('g', 1)} ${id('p', 2)}`, '画面に出た見た目 ボタン', '食い違い 1', '決まりの対象 1:1']);
});

test('前の選択を引き継いで初めの選択が初めの案と違う画面でも、同じ選択を作る', () => {
  const c = candidates();
  const first = press(renderHtml(c, VERSION), c, { 'colors.primary': id('v', 2), [id('p', 1)]: '画面専用', [id('p', 2)]: '基本', ボタン: '使わない', conflict: '1:2' });
  const base = baseOf(candidates());
  const shown = applyPrevious(candidates(), first.collected, VERSION);
  assert.notDeepEqual(baseOf(shown), base, '初めの選択が初めの案と違う');
  const again = press(renderHtml(shown, VERSION, base), shown, { conflict: '1:2' });
  assert.deepEqual(selectionFromAnswer(again.text, candidates(), VERSION), addSelectionIds(again.collected));
  assert.deepEqual(again.collected, first.collected);
});

test('食い違う組か基本の作りを選んでいないときは、文を作らない', () => {
  const c = candidates();
  const none = press(renderHtml(c, VERSION), c);
  assert.equal(none.text, '');
  assert.match(none.message, /どちらの文を採るか/);
  const noBase = press(renderHtml(c, VERSION), c, { conflict: '1:1', [id('p', 1)]: '変種' });
  assert.equal(noBase.text, '');
  assert.match(noBase.message, /基本の作りを選んでください/);
});

test('初めの案のままの答えの文は、版と確かめの印の行だけを持ち、値の中の script の終わりの札で画面が壊れない', () => {
  const c = { ...candidates(), conflicts: [] };
  const { collected, text } = press(renderHtml(c, VERSION), c);
  assert.deepEqual(text.split('\n'), [ANSWER_HEAD, `版: ${VERSION}`, `確認用のコード: ${collected['確かめの印']}`, ANSWER_TAIL]);
  assert.equal(collected['確かめの印'], fnv(canonical(collected)));
  assert.deepEqual(selectionFromAnswer(text, c, VERSION), addSelectionIds(collected));
  assert.equal(answerText(collected, baseOf(c), ANSWER_HEAD, ANSWER_TAIL), text);
});

test('版か確かめの印の行がない文は、読めない', () => {
  assert.throws(() => parseAnswer(`${ANSWER_HEAD}\n版: ${VERSION}\n${ANSWER_TAIL}`), AnswerError);
  assert.throws(() => parseAnswer(''), AnswerError);
});
