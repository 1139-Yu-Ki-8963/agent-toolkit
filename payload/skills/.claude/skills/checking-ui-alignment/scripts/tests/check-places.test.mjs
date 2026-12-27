#!/usr/bin/env node
// 目的: check-places.mjs のテスト。引用と、番号と、理由の組を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-places.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { checkPlaces } from '../check-places.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { read, runScript, sampleRoot, write } from './fixture.mjs';

test('番号の抜け、場所と理由の両方がない件、違う引用を外れにする', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project } = await sampleRoot(t);
  const file = path.join(tmp, '直す場所の記入.json');
  const settled = read(path.join(tmp, '決まった候補の一覧.json'));
  const form = read(file);
  assert.deepEqual(checkPlaces(project, settled, form), []);
  form.件[0].場所.引用 = 'ない文字';
  form.件[1].場所 = null;
  form.件.pop();
  const wrong = checkPlaces(project, settled, form).join('\n');
  for (const x of [/引用「ない文字」/, /合わない/, /番号 5 が 1 件でない/]) assert.match(wrong, x);
  write(file, form);
  assert.equal(runScript('check-places.mjs', '--tmp', tmp).code, 1);
});
test('「決まらない」の答えがあるときは、番号と理由を出して、終了コード 2 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  const file = path.join(tmp, '直す場所の記入.json');
  const form = read(file);
  Object.assign(form.件[0], { 答え: '決まらない', 場所: null, 決まらない理由: 'a.css を読めない' });
  write(file, form);
  const r = runScript('check-places.mjs', '--tmp', tmp);
  assert.equal(r.code, 2);
  assert.match(r.err, /番号 1\(a.css を読めない\)/);
});
