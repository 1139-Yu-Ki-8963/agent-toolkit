#!/usr/bin/env node
// 目的: scripts/決まり/登録の状態.sql を読む決まりが、形の外れと、JSON でないファイルと、書けない場所で、理由と次にすることを持って止まるかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/登録の状態.sql、references/変更の内容.schema.json、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { change, makeStage } from './stage.mjs';

const opt = { skip: AJV_SKIP };
const stopped = (r, code, reason) => {
  assert.equal(r.status, code, r.stderr);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  assert.match(r.stderr, reason);
};
test('形に合う JSON は通り、外れは 1 で止まる', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  assert.equal(s.propose().status, 0);
  s.put('tmp/変更の内容.json', {});
  stopped(s.propose(), 1, /変更の内容\.json が形のファイル 変更の内容\.schema\.json に合わない/);
});
test('ないファイルはないものとして進み、JSON でないファイルと書けない場所は 5', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  assert.equal(JSON.parse(s.current().stdout).ないファイル.length, 3);
  s.put('tmp/案', 'フォルダを作れないようにするファイル');
  stopped(s.propose(), 5, /に書けない/);
  s.put('tmp/変更の内容.json', '{');
  stopped(s.current(), 5, /変更の内容\.json を読めない/);
});
