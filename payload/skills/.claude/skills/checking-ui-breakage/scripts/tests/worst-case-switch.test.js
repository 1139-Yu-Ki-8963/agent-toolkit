#!/usr/bin/env node
// 目的: worst-case-switch.js のテスト。最小の偽の document の上で、?data= の読み取り、worstCasePick、worstCaseUrl、切り替えの出し方(6 つの状態の名前、属性、下の中央の固定、動きなし、選んだ状態)、?data= がないときと enabled が false のときに出さないこと、DOMContentLoaded で出ること、クリックで URL に状態が残ることを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: なし
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node worst-case-switch.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'worst-case-switch.js'), 'utf8');
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

function el(tag) {
  const e = { tag, attrs: {}, style: {}, children: [], listeners: {}, textContent: '', removed: false };
  e.setAttribute = (k, v) => { e.attrs[k] = v; };
  e.addEventListener = (k, f) => { e.listeners[k] = f; };
  e.appendChild = c => { e.children.push(c); return c; };
  e.remove = () => { e.removed = true; };
  return e;
}
function load(search, readyState) {
  const body = el('body');
  const listeners = {};
  const document = {
    readyState: readyState || 'complete', body, documentElement: el('html'),
    createElement: el,
    querySelector: sel => (sel === '[data-worst-case-switch]' ? body.children.find(c => 'data-worst-case-switch' in c.attrs && !c.removed) || null : null),
    addEventListener: (k, f) => { listeners[k] = f; },
  };
  const location = { search, href: 'http://localhost/page.html' + search };
  const window = { document, location };
  vm.runInNewContext(SRC, { window, URL, decodeURIComponent, String });
  return { window, body, document, listeners, location };
}
const sw = c => c.body.children.find(x => 'data-worst-case-switch' in x.attrs && !x.removed);

t('?data= がないときは、状態が null で、切り替えを出さず、ふだんのデータを返す', () => {
  const c = load('');
  assert.strictEqual(c.window.worstCaseState, null);
  assert.strictEqual(sw(c), undefined);
  assert.deepStrictEqual(c.window.worstCasePick('N', { worst: 'W' }), 'N');
});
t('?data= が 6 つの状態でない値のときも、何もしない', () => { const c = load('?data=foo'); assert.strictEqual(c.window.worstCaseState, null); assert.strictEqual(sw(c), undefined); });
t('worstCasePick は、sample ではふだんのデータ、ほかの状態では sets の組を返す', () => {
  const sets = { sample: 'S', worst: 'W', empty: [], one: ['1'], many: 'M', stop: 'P' };
  assert.strictEqual(load('?data=sample').window.worstCasePick('N', sets), 'N');
  assert.strictEqual(load('?data=worst').window.worstCasePick('N', sets), 'W');
  assert.deepStrictEqual(load('?data=empty').window.worstCasePick('N', sets), []);
  assert.strictEqual(load('?data=stop').window.worstCasePick('N', sets, true), 'P');
});
t('worstCasePick は、enabled が false のときふだんのデータを返し、切り替えを出さない', () => {
  const c = load('?data=worst');
  assert.ok(sw(c));
  assert.strictEqual(c.window.worstCasePick('N', { worst: 'W' }, false), 'N');
  assert.strictEqual(sw(c), undefined);
  const d = load('?data=worst', 'loading');
  d.window.worstCasePick('N', { worst: 'W' }, false);
  d.listeners.DOMContentLoaded();
  assert.strictEqual(sw(d), undefined);
});
t('worstCaseUrl は、.json を .worst-case.json に替え、クエリを保ち、ほかの拡張子は替えない', () => {
  const w = load('').window;
  assert.strictEqual(w.worstCaseUrl('/data/members.json'), '/data/members.worst-case.json');
  assert.strictEqual(w.worstCaseUrl('/data/members.json?v=1'), '/data/members.worst-case.json?v=1');
  assert.strictEqual(w.worstCaseUrl('/api/members'), '/api/members');
  assert.strictEqual(w.worstCaseUrl('/data/a.worst-case.json'), '/data/a.worst-case.json');
});
t('切り替えは、属性 data-worst-case-switch を持ち、下の中央に固定し、動きを付けず、6 つの状態の名前のボタンを持つ', () => {
  const c = load('?data=many'); const s = sw(c);
  assert.deepStrictEqual(s.children.map(b => b.textContent), ['ふだんのデータ', '点検用のデータ', '0 件', '1 件', '1,000 件', '処理が止まる値']);
  assert.match(s.style.cssText, /position:fixed/); assert.match(s.style.cssText, /left:50%/); assert.match(s.style.cssText, /bottom:/);
  assert.match(s.style.cssText, /system-ui/); assert.match(s.style.cssText, /#d9d9de/);
  assert.ok(!/animation/.test(s.style.cssText));
  s.children.forEach(b => assert.match(b.style.cssText, /transition:none/));
});
t('選ばれた状態のボタンだけが白い背景と aria-pressed を持つ', () => {
  const s = sw(load('?data=one'));
  assert.deepStrictEqual(s.children.map(b => b.attrs['aria-pressed']), ['false', 'false', 'false', 'true', 'false', 'false']);
  assert.deepStrictEqual(s.children.map(b => /background:#fff/.test(b.style.cssText)), [false, false, false, true, false, false]);
});
t('ボタンを押すと、選んだ状態が URL の ?data= に残る', () => {
  const c = load('?data=worst'); const s = sw(c);
  // children[2] は、状態のボタンの並びの 3 つ目の empty のボタンのため。
  s.children[2].listeners.click();
  assert.strictEqual(c.window.location.href, 'http://localhost/page.html?data=empty');
});
t('読み込み中は DOMContentLoaded で切り替えを出す(描く処理とは独立)', () => {
  const c = load('?data=stop', 'loading');
  assert.strictEqual(sw(c), undefined);
  c.listeners.DOMContentLoaded();
  assert.ok(sw(c));
});
process.exit(failed ? 1 : 0);
