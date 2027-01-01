#!/usr/bin/env node
// 目的: 公開パスの頭の関数 withPublicPrefix と loginUrlsFrom が、e2e-facts.mjs に 1 つだけあることと、頭の端の入力での振る舞いを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の e2e-facts.mjs、e2e-layout.mjs と、setting-up-e2e-test-data の scripts の e2e-layout.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withPublicPrefix } from '../../../共通/scripts/e2e-layout.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const mine = path.join(here, '..');
const other = path.join(here, '..', '..', '..', 'setting-up-e2e-test-data', 'scripts');
const files = ['e2e-facts.mjs'].map((f) => path.join(mine, f));
const read = (f) => fs.readFileSync(f, 'utf8');
// 関数 loginUrlsFrom の字(function の行から、行頭の } の行まで)を取り出すため
const fnText = (src) => src.match(/^function loginUrlsFrom\(info\) \{\n[\s\S]*?\n\}\n/m)?.[0];

test('loginUrlsFrom は、e2e-facts.mjs に 1 つだけある', () => {
  const texts = files.map((f) => fnText(read(f)));
  texts.forEach((t, i) => assert.ok(t, `${path.basename(files[i])} に loginUrlsFrom がある`));
  const all = fs.readdirSync(mine).filter((f) => f.endsWith('.mjs') && read(path.join(mine, f)).includes('function loginUrlsFrom('));
  assert.deepEqual(all, ['e2e-facts.mjs']);
});

test('withPublicPrefix は、使うファイルが e2e-layout.mjs から読み、2 つのスキルの e2e-layout.mjs は同じ字である', () => {
  // withPublicPrefix を自分で呼ぶファイルは、e2e-layout.mjs から読む(e2e-facts.mjs は、頭を test-cases.mjs の startOf に渡すので、呼ばない)。
  files.filter((f) => /\bwithPublicPrefix\(/.test(read(f))).forEach((f) => assert.match(read(f), /import \{[^}]*\bwithPublicPrefix\b[^}]*\} from '(?:\.\/|(?:\.\.\/)+共通\/scripts\/)e2e-layout\.mjs';/, `${path.basename(f)} が withPublicPrefix を読む`));
  // withPublicPrefix を呼ぶファイルが、e2e-layout.mjs からの import にその名前を持つことを確かめる
  assert.match(read(path.join(mine, 'test-cases.mjs')), /import \{[^}]*\bwithPublicPrefix\b[^}]*\} from '(?:\.\/|(?:\.\.\/)+共通\/scripts\/)e2e-layout\.mjs';/);
  assert.equal(read(path.join(mine, 'e2e-layout.mjs')), read(path.join(other, 'e2e-layout.mjs')));
});

// loginUrlsFrom は、取り出した同じ字の関数を一時フォルダのモジュールに書いて読み込み、動かす。
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prefix-same-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
fs.writeFileSync(path.join(tmp, 'fn.mjs'), `export ${fnText(read(files[0]))}`);
const { loginUrlsFrom } = await import(pathToFileURL(path.join(tmp, 'fn.mjs')).href);
const headOf = (value) => loginUrlsFrom({ categories: { 画面: { facts: [{ name: '公開パスの頭', value }] } } }).head;
const prefix = (url, value) => withPublicPrefix(url, headOf(value));

test('頭が /shop のとき、/orders は /shop/orders に、/shopping は /shop/shopping になる', () => {
  assert.equal(prefix('/orders', '/shop'), '/shop/orders');
  assert.equal(prefix('/shopping', '/shop'), '/shop/shopping');
});

test('頭が /shop のとき、/shop、/shop?x=1、/shop#top、//cdn.example.com/x、origin 付きの URL は、そのまま返す', () => {
  for (const u of ['/shop', '/shop?x=1', '/shop#top', '//cdn.example.com/x', 'https://app.example.com/orders']) assert.equal(prefix(u, '/shop'), u);
});

test('頭の値の形が崩れているとき(/shop/、shop、空白を持つ値、/)と、頭の行がないときは、頭なしとして扱う', () => {
  for (const v of ['/shop/', 'shop', '/sh op', '/', 'なし', '']) assert.equal(prefix('/orders', v), '/orders', `頭「${v}」`);
  assert.equal(withPublicPrefix('/orders', loginUrlsFrom({}).head), '/orders');
});

test('頭の値が前か後ろに空白を持つとき(例: " /shop")は、空白を除かず、形の崩れた頭として頭なしにし、URL をそのまま返す', () => {
  for (const v of [' /shop', '/shop ', ' /shop ']) {
    assert.equal(headOf(v), v, `頭「${v}」を除かずに持つ`);
    assert.equal(prefix('/reservations', v), '/reservations', `頭「${v}」`);
  }
});
