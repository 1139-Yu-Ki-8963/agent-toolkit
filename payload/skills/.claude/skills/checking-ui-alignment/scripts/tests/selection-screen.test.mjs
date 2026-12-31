#!/usr/bin/env node
// 目的: 選ぶ画面の共通の部品の写しが、整列の指摘の形で、開いた直後は何も選ばず、選んだ番号と案と理由からチャットに貼る文を作るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../selection-screen.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import selection from '../../../共通/scripts/selection-screen.js';

const items = [{ number: 1, options: 0 }, { number: 2, options: 2 }, { number: 3, options: 0 }, { number: 4, options: 0, locked: true }];
const config = { listPlace: '見本/ui-check-results/2026-01-01-0900', version: '0123456789abcdef', kind: 'design', items };
const state = (more) => ({ checked: {}, plan: {}, value: {}, skip: {}, ...more });

test('何も選ばないときは文を作らない', () => {
  assert.equal(selection.buildRequestText(config, state({})).text, '');
});
test('選んだ番号、案、直さない理由を文に書く', () => {
  const r = selection.buildRequestText(config, state({ checked: { 1: true, 2: true }, plan: { 2: 2 }, skip: { 3: '見出しの形' } }));
  assert.equal(r.text, ['見本/ui-check-results/2026-01-01-0900 の指摘を直して。', '一覧の版: 0123456789ab', '1 を直して。', '2 は案 2。', '3 は直さない(見出しの形)。'].join('\n'));
});
test('案を選んでいない指摘があるときは、理由を出して文を作らない', () => {
  const r = selection.buildRequestText(config, state({ checked: { 2: true } }));
  assert.equal(r.text, '');
  assert.match(r.blocked, /2 の案/);
});
test('画面は、チェックのない入力と押せないコピーのボタンを持つ', () => {
  const { html, css, js } = selection.render({ items: items.map((e) => ({ ...e, title: 'ずれ', where: '画面', options: e.options ? [{ n: 1, label: 'a' }, { n: 2, label: 'b' }] : [] })), listPlace: config.listPlace, version: config.version, kind: 'design' });
  assert.match(html, /id="fs-copy" disabled/);
  assert.doesNotMatch(html, /\schecked[\s>=]/);
  assert.ok(css.length > 0 && js.length > 0);
});
