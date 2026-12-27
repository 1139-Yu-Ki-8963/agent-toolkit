#!/usr/bin/env node
// 目的: check-parts.mjs のテスト。引用と、開閉の属性の確かめを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-parts.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { checkParts, tagAround } from '../check-parts.mjs';
import { SAMPLE } from '../make-sample.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { read, runScript, sampleRoot, write } from './fixture.mjs';

const scope = { 作業フォルダ: path.join(SAMPLE, 'project'), 画面の一覧: [{ id: 'S1' }] };
const form = () => read(path.join(SAMPLE, '画面の部品の記入.json'));

test('見本の記入は、外れも、属性がない操作も持たない', () => assert.deepEqual(checkParts(scope, form()), { wrong: [], bare: [] }));
test('画面が足りない記入と、違う引用を外れにする', () => {
  const f = form();
  f.画面[0].見出し[0].引用 = '<h2>ない</h2>';
  assert.match(checkParts(scope, f).wrong.join(), /見出し\/0/);
  assert.match(checkParts(scope, { 画面: [] }).wrong.join(), /S1 が 1 件でない/);
});
test('開閉の属性がないクリックを挙げ、ポインタを重ねる操作は挙げない', () => {
  const f = form();
  const h2 = f.画面[0].見出し[0];
  f.画面[0].開く部品.push({ 名前: '見出し', 操作: 'クリック', キー: null, ...h2 }, { 名前: '見出しの説明', 操作: 'ポインタを重ねる', キー: null, ...h2 });
  assert.deepEqual(checkParts(scope, f).bare.length, 1);
});
test('2 行に分かれたタグの全体を見る', () => assert.match(tagAround(['<button', '  class="a"', '  aria-expanded="false">'], 1), /aria-expanded/));
test('外れは終了コード 1、属性がない操作は 6 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  const file = path.join(tmp, '画面の部品の記入.json');
  assert.equal(runScript('check-parts.mjs', '--tmp', tmp).code, 0);
  const f = read(file);
  f.画面[0].開く部品.push({ 名前: '見出し', 操作: 'クリック', キー: null, ...f.画面[0].見出し[0] });
  write(file, f);
  assert.equal(runScript('check-parts.mjs', '--tmp', tmp).code, 6);
  f.画面[0].決まらない.push({ 要素: '.bar', 問い: '上部の帯', 理由: '描くファイルを読めない' });
  write(file, f);
  const open = runScript('check-parts.mjs', '--tmp', tmp);
  assert.equal(open.code, 2);
  assert.match(open.err, /「.bar」が上部の帯か/);
  write(file, { 画面: [{ id: 'S1' }] });
  assert.equal(runScript('check-parts.mjs', '--tmp', tmp).code, 1);
});
