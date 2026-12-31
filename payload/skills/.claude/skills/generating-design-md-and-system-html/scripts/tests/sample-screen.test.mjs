#!/usr/bin/env node
// 目的: build-html.mjs が、見本の画面のひな形の部品の使いみちと固定の表の部品の使いみちが一致すること、決めた値の変数と部品の基本の作りが見本の画面に出ること、決めていない部品に「決めていない」の点線の囲みが出ること、外の仕組みの CSS で見た目が決まる部品(定義のないクラスだけの作りと、部品の仕組みのタグ)にその点線の囲みが出ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-html.mjs と、スキルの assets/見本の画面.html
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MARK_EXTERNAL, MARK_UNDECIDED, ROLES, SCREEN_FILE, TAG_NAMES, TOKEN_USES, renderScreen, standardTag, undrawnParts, varName } from '../build-html.mjs';

const part = (id, tag, group, builds) => ({ id, tag, group, builds, evidence: 'a:1' });
const value = (id, token, v) => ({ id, role: 'r', token, value: v, evidence: 'a:1', count: 1 });

test('ひな形の部品の使いみちと、固定の表の部品の使いみちが、同じ集まりである', () => {
  // 固定の見本の画面の、置き場の名前をすべて集める。
  const roles = [...fs.readFileSync(SCREEN_FILE, 'utf8').matchAll(/\{\{(?:open:|close:)?([a-z-]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(roles)].sort(), Object.keys(ROLES).sort());
});

test('決めた値は変数になり、基本の作りの部品はクラスと部品の番号を持つ', () => {
  const r = renderScreen({ decisions: { values: [value('D1', 'colors.primary', '#1A5FB4')], parts: [part('D2', 'button', 'G001', [{ build: 'button.btn', kind: '基本' }, { build: 'button.btn.btn-small', kind: '変種' }])] }, inventory: { 部品: [], クラス: { btn: { 定義がある: true } } } });
  assert.match(r.css, new RegExp(`${varName('colors.primary')}:#1A5FB4`));
  assert.match(r.html, /<button class="btn" type="button" data-ds-role="search-submit" data-ds-state="決めた" data-ds-part="D2">検索<\/button>/);
  assert.equal(r.slots.filter((s) => s.tag === 'button' && s.part === 'D2').length, 6);
  const primary = r.tokenRows.find((t) => t.token === 'colors.primary');
  assert.deepEqual([primary.state, primary.value], ['決めた', '#1A5FB4']);
  assert.equal(r.tokenRows.find((t) => t.token === 'colors.text').state, MARK_UNDECIDED);
});

test('基本の作りがない部品と部品の決定がないタグは、中立の見た目で描き、「決めていない」の点線の囲みを同じタグに 1 つ付ける', () => {
  const r = renderScreen({ decisions: { values: [], parts: [part('D2', 'button', 'G001', [{ build: 'button.btn', kind: '変種' }])] }, inventory: {} });
  assert.equal(r.slots.every((s) => s.state === MARK_UNDECIDED), true);
  const marks = [...r.html.matchAll(/data-ds-mark="決めていない"/g)].length;
  assert.equal(marks, new Set(r.slots.map((s) => s.tag)).size);
  assert.doesNotMatch(r.html, /class="btn"/);
  assert.match(r.html, /<table data-ds-role="list-table"/);
});

test('決めていない部品ごとに 1 つずつ、部品の名前つきの点線の囲みが、その部品の上か横に出る', () => {
  const r = renderScreen({ decisions: { values: [], parts: [] }, inventory: {} });
  // 「決めていない」の印の文だけを集める。
  const texts = [...r.html.matchAll(/data-ds-mark="決めていない">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(texts.sort(), [...new Set(r.slots.map((s) => s.tag))].map((t) => `${MARK_UNDECIDED}: ${TAG_NAMES[t]}`).sort());
  assert.match(r.html, /決めていない: メッセージの欄<\/span><\/div><div class="ds-message"/);
  assert.match(r.html, /決めていない: 一覧の表<\/span><\/div><table /);
  assert.match(r.html, /<th [^>]*>注文番号<span [^>]*>決めていない: 一覧の見出しのセル<\/span><\/th>/);
});

test('同じ種類の決めていない部品を 2 つ置くと、人に見せる点線の囲みは 1 つで、data-undecided は両方に付く', () => {
  const r = renderScreen({ decisions: { values: [], parts: [] }, inventory: {}, template: '{{search-submit|検索}} {{search-clear|クリア}}' });
  assert.equal([...r.html.matchAll(/data-ds-mark="決めていない"/g)].length, 1);
  assert.equal([...r.html.matchAll(/<button [^>]*data-undecided="ボタン"/g)].length, 2);
  assert.doesNotMatch(r.html, /data-external-style/);
});

test('定義のないクラスだけの基本の作りと、部品の仕組みのタグには、外の仕組みの CSS で決まる点線の囲みが出る', () => {
  const inv = { 部品: [{ タグ: 'ui_button', クラス: ['btn-main'], 仕組みのタグ: true }], クラス: { 'x-field': { 定義がある: false }, 'btn-main': { 定義がある: true } } };
  const r = renderScreen({ decisions: { values: [], parts: [part('D3', 'input', 'G002', [{ build: 'input.x-field', kind: '基本' }]), part('D4', 'ui_button', 'G003', [{ build: 'ui_button.btn-main', kind: '基本' }])] }, inventory: inv });
  assert.match(r.html, /<input class="x-field" type="text" data-ds-role="search-text" data-ds-state="見た目は外の仕組みの CSS で決まる"/);
  assert.match(r.html, /<ui_button class="btn-main" type="button" data-ds-role="toolbar-back" data-ds-state="見た目は外の仕組みの CSS で決まる" data-ds-part="D4" data-external-style="ボタン">戻る<\/ui_button>/);
  assert.match(r.html, new RegExp(`data-ds-mark="${MARK_EXTERNAL}"`));
});

test('部品の仕組みのタグの名前は、固定の表で標準のタグに対応する', () => {
  assert.equal(standardTag('button'), 'button');
  assert.equal(standardTag('ui_button'), 'button');
  assert.equal(standardTag('x-select'), 'select');
  assert.equal(standardTag('x-date-input'), 'input');
  assert.equal(standardTag('x-unknown'), null);
});

test('固定の表のトークンは、変数の名前と使う場所を持つ', () => {
  for (const [token, use] of TOKEN_USES) { assert.match(varName(token), /^--ds-[A-Za-z0-9-]+$/); assert.ok(use.length > 0); }
});

test('影の値の決定は、メッセージの欄の box-shadow の変数になる', () => {
  const r = renderScreen({ decisions: { values: [value('D5', 'elevation.sm', '0 1px 2px #000000')], parts: [] }, inventory: {} });
  assert.match(r.css, /--ds-elevation-sm:0 1px 2px #000000/);
  assert.match(r.css, /box-shadow:var\(--ds-elevation-sm,none\)/);
  assert.equal(r.tokenRows.find((t) => t.token === 'elevation.sm').state, '決めた');
});

test('決めた部品は、同じタグの最初の要素の横に「決めた」の実線の囲みを 1 つ持ち、囲みの文は部品の使いみちの名前と部品の中身を持つ', () => {
  const parts = [part('D2', 'button', 'G001', [{ build: 'button.btn', kind: '基本' }]), part('D3', 'input', 'G002', [{ build: 'input[type=text].wide', kind: '基本' }])];
  const r = renderScreen({ decisions: { values: [], parts }, inventory: { クラス: { btn: { 定義がある: true }, wide: { 定義がある: true } } } });
  // 「決めた」の印の文だけを集める。
  const marks = [...r.html.matchAll(/data-ds-mark="決めた">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(marks.sort(), ['決めた: ボタン(button G001、D2、基本の作り button.btn)', '決めた: 入力欄(input G002、D3、基本の作り input[type=text].wide)'].sort());
  assert.match(r.html, /<input class="wide" type="text" data-ds-role="search-text" data-ds-state="決めた" data-ds-part="D3"/);
  assert.match(r.css, /\.ds-mark\[data-ds-mark="決めた"\]\{border:1px solid #15803d/);
});

test('見本の画面の部品の使いみちに当たらない決めた部品は、undrawnParts が挙げる(標準のタグに対応しないタグと、同じタグの 2 つ目のまとまり)', () => {
  const parts = [
    part('D2', 'button', 'G001', [{ build: 'button.btn', kind: '基本' }]),
    part('D3', 'button', 'G002', [{ build: 'button.other', kind: '基本' }]),
    part('D4', 'x-widget', 'G003', [{ build: 'x-widget[type=text].wide', kind: '基本' }]),
    part('D5', 'x-widget', 'G004', [{ build: 'x-widget.old', kind: '使わない' }]),
  ];
  assert.deepEqual(undrawnParts(parts).map((p) => p.id), ['D3', 'D4']);
  assert.deepEqual(undrawnParts([]), []);
});
