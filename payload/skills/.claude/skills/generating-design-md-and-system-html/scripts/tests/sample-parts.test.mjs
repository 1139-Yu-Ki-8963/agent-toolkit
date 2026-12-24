#!/usr/bin/env node
// 目的: sample-parts.mjs が、css の外の url() と @import を消し、テンプレートのタグを「(文言)」にし、作りに当たる要素を取り出し、取り出せない引用で null と終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の sample-parts.mjs と、assets/画面のファイルの書き方.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dsh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));

import { cleanCss, neutralizeTemplates, extractElement } from '../sample-parts.mjs';

test('css の data: でない url() と @import を消し、data: の url() は残す', () => {
  const r = cleanCss('@import url("a.css");\n.a{background:url(img/a.png)}.b{background:url(data:image/png;base64,AA)}');
  assert.equal(r.removed, 2);
  assert.ok(!r.css.includes('a.png') && !r.css.includes('@import'));
  assert.ok(r.css.includes('url(data:image/png;base64,AA)'));
});

test('テンプレートのタグ 4 種を「(文言)」にする', { skip: AJV_SKIP }, () => {
  assert.equal(neutralizeTemplates('<b><%= x %>{{ y }}<x-widget type="text" value="sample" />{ z }</b>'), '<b>(文言)(文言)(文言)(文言)</b>');
});

test('設定の JSON の「テンプレートの区切り」のすべての組で囲まれた部分を「(文言)」にする', { skip: AJV_SKIP }, () => {
  const rules = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', '画面のファイルの書き方.json'), 'utf8'));
  for (const [open, close] of rules['テンプレートの区切り']) assert.equal(neutralizeTemplates(`<p>${open} 中身 ${close}</p>`), '<p>(文言)</p>', `${open} ${close}`);
});

test('標準のタグにない名前の自己閉じタグは、名前の形によらず「(文言)」にする', { skip: AJV_SKIP }, () => {
  assert.equal(neutralizeTemplates('<p><app-field name="code" /><tpl:msg key="k"/><Item /><ui.label/></p>'), '<p>(文言)(文言)(文言)(文言)</p>');
});

test('標準のタグの自己閉じタグは、HTML も SVG も大文字と小文字によらず、そのまま残す', { skip: AJV_SKIP }, () => {
  const s = '<input type="text" /><br /><img src="a.png"/><svg><clipPath id="c"/><path d="M0 0"/><linearGradient id="g" /></svg><BR/>';
  assert.equal(neutralizeTemplates(s), s);
});

test('取り出す作りのタグの自己閉じタグは残し、その中のほかの標準でない自己閉じタグだけを「(文言)」にする', { skip: AJV_SKIP }, () => {
  assert.equal(neutralizeTemplates('<x-widget type="text" /><app-field name="code" />', 'x-widget'), '<x-widget type="text" />(文言)');
  assert.equal(extractElement('<p><app-field name="code" /><x-widget type="text" class="wide" /></p>', 'x-widget[type=text].wide').html, '<x-widget type="text" class="wide" />');
});

test('作りに当たる要素を、クラスの集まりが同じ開きタグから閉じタグまで取り出す', { skip: AJV_SKIP }, () => {
  const r = extractElement('<div><button class="btn btn-small">{{ a }}</button></div>', 'button.btn.btn-small');
  assert.equal(r.html, '<button class="btn btn-small">(文言)</button>');
  assert.equal(extractElement('<button class="btn btn-small">a</button><button class="btn">b</button>', 'button.btn').html, '<button class="btn">b</button>');
});

test('閉じタグがない引用は、開きタグと「(文言)」と閉じタグを追加する', { skip: AJV_SKIP }, () => {
  assert.equal(extractElement('<button class="btn">送信', 'button.btn').html, '<button class="btn">(文言)</button>');
});

test('th と td は table の中に入れ、外を読む属性と script は消す', { skip: AJV_SKIP }, () => {
  assert.equal(extractElement('<th class="h">x</th>', 'th.h').html, '<table><tbody><tr><th class="h">x</th></tr></tbody></table>');
  const r = extractElement('<a class="l" href="https://example.com" onclick="f()"><img src="a.png">t</a>', 'a.l');
  assert.equal(r.html, '<a class="l" href="#"><img>t</a>');
});

test('作りの属性の条件と、正規表現の記号を持つクラスを読む', { skip: AJV_SKIP }, () => {
  assert.equal(extractElement('<input type=radio class="a(b)"><input type=text class="a(b)">', 'input[type=text].a(b)').html, '<input type=text class="a(b)">');
  assert.equal(extractElement('<input type="radio">', 'input[type=text]'), null);
});

test('作りに当たる要素がない引用は null、コマンドは終了コード 1', { skip: AJV_SKIP }, () => {
  assert.equal(extractElement('{items.map(i => <Item />)}', 'button.btn'), null);
  assert.equal(run('sample-parts.mjs', 'element', 'button.btn', '{x}').status, 1);
  assert.equal(run('sample-parts.mjs', 'element', 'button.btn', '<button class="btn">a</button>').stdout, '<button class="btn">a</button>\n');
  assert.equal(run('sample-parts.mjs').status, 2);
});
