#!/usr/bin/env node
// 目的: build-report.mjs が、外を読む要素のない HTML を書き、リポジトリの中の文を要素にしないことと、部品の仕組みのタグの章と部品の表の種類の属性と出どころを載せることと、値の使いみちごとの見つかり方の章の位置、並び、印、中身と、雛形の名前を値に置き換えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-report.mjs、スキルのフォルダの ../共通/assets/skill-output-theme.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildHtml, fillTemplate } from '../../../共通/scripts/build-report.mjs';
import { collect } from '../collect-inventory.mjs';
import { writeFixture, writeMechanismFixture } from '../make-sample.mjs';
import { fileURLToPath } from 'node:url';

// 共通の切り替えの JS(../共通/assets/skill-output-theme.js)の script。報告の HTML が持つ script は、これだけとする
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('集めた値を載せ、切り替えの JS のほかに script と link と src を持たない', { skip: AJV_SKIP }, () => {
  const full = buildHtml(collect(writeFixture(path.join(tmp, 'p')), '2026-01-15T09:00'));
  assert.ok(full.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  // 共通の切り替えの JS は持ってよいので、報告の中身だけを見るために除く
  const html = full.replace(THEME_SCRIPT, '');
  assert.ok(html.includes('#1a5fb4'));
  assert.ok(html.includes('ext-only'));
  // 1 枚だけで開ける HTML にするので、外のファイルを読む書き方がないことを、大文字と小文字を分けずに見る
  assert.doesNotMatch(html, /<(script|link|img|iframe)\b/i);
  assert.doesNotMatch(html, /url\(/i);
});

test('雛形に入れる値の中の {{…}} は、そのまま出し、値がない名前は誤りにする', () => {
  assert.equal(fillTemplate('<p>{{a}}{{b}}</p>', { a: '{{b}}$&', b: '1' }), '<p>{{b}}$&1</p>');
  assert.throws(() => fillTemplate('{{ない}}', {}));
});

test('部品の仕組みのタグの章と、種類の属性と出どころを部品の表に載せる', { skip: AJV_SKIP }, () => {
  const d = writeMechanismFixture(writeFixture(path.join(tmp, 'mech')));
  const html = buildHtml(collect(d, '2026-01-15T09:00'));
  assert.ok(html.includes('<h2>部品の仕組みのタグ(2 種類)</h2>'));
  assert.ok(html.includes('<td>primary</td>'));
  assert.ok(html.includes('スクリプトが集めた'));
  assert.ok(html.includes('<td>V001</td>'));
});

// 値の使いみちごとの見つかり方の章。
const sectionOf = (html, title) => html.split('<section class="so-card">').find((s) => s.startsWith(`<h2>${title}</h2>`)) ?? '';

test('値の使いみちごとの見つかり方の章は、調べた範囲の章のすぐ後ろに置き、決まっていないものを上に、黄色の印と一緒に出す', { skip: AJV_SKIP }, () => {
  const html = buildHtml(collect(writeFixture(path.join(tmp, 'usage')), '2026-01-15T09:00'));
  // 報告の章の題だけを、書かれた順に取り出す。
  const titles = [...html.matchAll(/<section class="so-card"><h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(titles.slice(0, 2), ['調べた範囲', '値の使いみちごとの見つかり方']);
  const s = sectionOf(html, '値の使いみちごとの見つかり方');
  assert.ok(s.indexOf('案件の中で決まっていない(') < s.indexOf('案件の中で決まっている('), '決まっていないものが先');
  assert.ok(s.includes('<span class="so-tag so-tag-warn">案件の中で決まっていない</span>'));
  assert.ok(s.includes('主の色(ボタンの背景の色)'));
  assert.ok(s.includes(`${'外の CSS のファイルか、画面の URL を渡す'}`));
});

test('決まっている使いみちは、緑の印と、いちばん多い値と場所の数だけを 1 行で出し、定義がリポジトリにない部品には印を付ける', { skip: AJV_SKIP }, () => {
  const d = path.join(tmp, 'usage2');
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'a.css'), 'body { color: #111111; }\np { color: #111111; }\n');
  fs.writeFileSync(path.join(d, 'a.html'), '<link rel="stylesheet" href="a.css">\n<div class="x-button">a</div>\n<div class="x-button">b</div>\n');
  const s = sectionOf(buildHtml(collect(d, '2026-01-15T09:00')), '値の使いみちごとの見つかり方');
  // 画面に出る並びを決めているので、名前、判定の札、値の順が続いていることを、括弧と点を文字として見る
  assert.match(s, /<li>本文の文字の色\(本文のタグの文字の色\) <code class="so-code">colors\.text<\/code> <span class="so-tag so-tag-ok">案件の中で決まっている<\/span> いちばん多い値 <code class="so-code">#111111<\/code> 2 か所<\/li>/);
  // 部品の名前、か所の数、定義の札の順が続いていることを、点を文字として見る
  assert.ok(/<code class="so-code">div\.x-button<\/code> 2 か所 <span class="so-tag so-tag-warn">定義がリポジトリにない<\/span>/.test(s));
  assert.ok(s.includes('外の仕組みの CSS(画面が読み込む部品の仕組みの CSS)で決まると見られる'));
});
