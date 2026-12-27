#!/usr/bin/env node
// 目的: save-fix-result.mjs のテスト。結果の行の文を JSON にすることと、形の違う文で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../save-fix-result.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { resultOf } from '../save-fix-result.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { runScript, sampleRoot } from './fixture.mjs';

test('直したファイルの有無と、選んだ線の番号と案を取り出す', () => {
  assert.deepEqual(resultOf('src/a.css、src/b.css', '5 は案 2、7 は案 1'), { 直したファイルがある: true, 選んだ線: [{ 番号: 5, 案: 2 }, { 番号: 7, 案: 1 }] });
  assert.deepEqual(resultOf('なし', 'なし'), { 直したファイルがある: false, 選んだ線: [] });
});
test('文がないときと、選んだ線の形が違うときは止まる', () => {
  assert.throws(() => resultOf('', 'なし'), /文がない/);
  assert.throws(() => resultOf('a.css', '5 は 2'), /の形でない/);
});
test('依頼の番号があれば書いて 0、なければ 2 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  fs.writeFileSync(path.join(tmp, '直しの依頼.json'), JSON.stringify({ 依頼: [{ 番号: 1, 一覧: '/a.json', 文: 'a' }] }));
  const run = (n) => runScript('save-fix-result.mjs', '--tmp', tmp, '--number', n, '--files', 'a.css', '--lines', 'なし').code;
  assert.equal(run('1'), 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, '直しの結果-1.json'), 'utf8')), { 直したファイルがある: true, 選んだ線: [] });
  assert.equal(run('2'), 2);
});
