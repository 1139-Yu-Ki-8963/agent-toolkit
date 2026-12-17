#!/usr/bin/env node
// 目的: parse-markup.mjs が、要素と引用、クラス、読み込みを取り出し、コメントと型の書き方を要素にしないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の parse-markup.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classesFrom, parseMarkup } from '../parse-markup.mjs';

test('テンプレートのタグを属性に持つ要素を読み、閉じタグまでを引用にする', () => {
  const r = parseMarkup('<!-- <b class="x"> -->\n<div class="a <%= b %>" title="<%= "t" %>">\n  <div>中</div>\n</div>\n', '.jsp');
  assert.equal(r.要素.length, 2);
  assert.equal(r.要素[0].行, 2);
  assert.ok(r.要素[0].引用.endsWith('</div>\n</div>'));
  const c = classesFrom(r.要素[0], '.jsp');
  assert.deepEqual(c.classes, ['a']);
  assert.equal(c.dynamic.length, 1);
});

test('tsx の型の書き方は要素にせず、部品の名前と組み立てるクラスを分ける', () => {
  const r = parseMarkup("const a = useState<Item>(null);\nconst x = <Button className={`btn ${k}`} onClick={() => a > 1} />;\n", '.tsx');
  assert.deepEqual(r.要素.map((e) => e.tag), ['Button']);
  const c = classesFrom(r.要素[0], '.tsx');
  assert.deepEqual(c.classes, ['btn']);
  assert.equal(c.dynamic.length, 1);
});

test('読み込みは、link と script と css とパッケージの import を出し、相対の JS は出さない', () => {
  assert.deepEqual(parseMarkup('<link rel="stylesheet" href="a.css"><script src="b.js"></script>', '.html').読み込み.map((l) => l.種類), ['stylesheet', 'script']);
  assert.deepEqual(parseMarkup("import a from './a';\nimport 'x.css';\nconst b = require('pkg');\n", '.js').読み込み.map((l) => `${l.種類}:${l.先}`), ['stylesheet:x.css', 'import:pkg']);
});

const tagsOf = (text, ext) => parseMarkup(text, ext).要素.map((e) => `${e.tag}:${classesFrom(e, ext).classes.join(' ')}`);

test('開始タグの中にテンプレートのタグを持つ要素と、そのクラスを読む', () => {
  assert.deepEqual(tagsOf('<th class="cell" <%= attr %>>名前</th>', '.erb'), ['th:cell']);
  assert.deepEqual(tagsOf('<th <%= attr("id", \'x\') %> class="cell">名前</th>', '.erb'), ['th:cell']);
  assert.deepEqual(tagsOf('<th<%= attr %> class="cell">名前</th>', '.erb'), ['th:cell']);
  assert.deepEqual(tagsOf('<th class="cell" <c:if test="${a}">hidden</c:if>>名前</th>', '.jsp').filter((x) => x.startsWith('th:')), ['th:cell']);
  assert.deepEqual(tagsOf('<th class="cell" <#if x>hidden</#if>>名前</th>', '.ftl'), ['th:cell']);
});

test('テンプレートのタグの中の引用符で、クラスの値を切らない', () => {
  assert.deepEqual(tagsOf('<th class="cell {% if x == "y" %}on{% endif %}">名前</th>', '.html'), ['th:cell']);
  assert.deepEqual(tagsOf('<th class="cell <%= x == "y" ? "on" : "off" %>" <%= attr %>>名前</th>', '.erb'), ['th:cell']);
  assert.deepEqual(tagsOf('<th class="cell {{ t("x") }}">名前</th>', '.hbs'), ['th:cell']);
});

test('HTML と SVG の標準のタグにないタグは、名前の形に関わらず、仕組みを真にした要素にする', () => {
  const text = '<ui_button type="primary" class="btn-main"/>\n<ui_input type="text"></ui_input>\n<linearGradient id="g"></linearGradient>\n<div class="a"></div>\n';
  assert.deepEqual(tagsOf(text, '.erb'), ['ui_button:btn-main', 'ui_input:', 'lineargradient:', 'div:a']);
  assert.deepEqual(parseMarkup(text, '.erb').要素.map((e) => e.仕組み), [true, true, false, false]);
  assert.equal(parseMarkup('<Button class="a"/>', '.jsx').要素[0].仕組み, true);
  assert.equal(parseMarkup('<Button class="a"/>', '.html').要素[0].仕組み, false);
});
