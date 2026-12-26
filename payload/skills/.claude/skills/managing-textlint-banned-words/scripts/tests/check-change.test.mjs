#!/usr/bin/env node
// 目的: scripts/check-change.mjs が、種別の「決まらない」で止まるかを確かめる
// 引数: なし
// 読むもの: scripts/check-change.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { change, makeStage, REQUEST } from './stage.mjs';

test('決まっているときは 0、決まらないときは 6 と語、引数がないときは 2、ファイルがないときは 5', { skip: AJV_SKIP }, () => {
  const s = makeStage();
  const ok = s.put('tmp/a.json', change({ 追加と変更: [REQUEST] }));
  const open = s.put('tmp/b.json', change({ 追加と変更: [{ ...REQUEST, 種別: '決まらない' }] }));
  assert.equal(s.call('check-change', [ok]).status, 0);
  const r = s.call('check-change', [open]);
  assert.equal(r.status, 6);
  assert.match(r.stderr, /概ね/);
  assert.equal(s.call('check-change', []).status, 2);
  assert.equal(s.call('check-change', [path.join(s.root, 'none.json')]).status, 5);
});
