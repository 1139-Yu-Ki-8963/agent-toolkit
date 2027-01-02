#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/分ける.sql から呼ぶ 形態素解析と検査を動かす.mjs が、正しい入力では例文の形態素を渡し、壊れた入力ではパッケージを動かさずに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../形態素解析と検査を動かす.mjs、../決まり/まとめ.sql/分ける.sql、./stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル(stage.mjs の後始末が消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { change, makeStage, REQUEST } from './stage.mjs';

const stage = (content) => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', content);
  s.put('work/linter/ai-words-dict.json', { entries: [] });
  return s;
};

test('変更の内容がある入力は、例文の形態素を渡して、終了コード 0', () => {
  const r = stage(change({ 追加と変更: [REQUEST] })).run('分ける');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /概\/字\/\*\/概\(surface_form\)/);
});

test('変更の内容の JSON が壊れているときは、パッケージを動かさずに止まる', () => {
  const r = stage('{').run('分ける');
  assert.equal(r.status, 5, r.stderr);
  assert.match(r.stderr, /JSON として解析できない/);
  assert.doesNotMatch(r.stdout, /surface_form/);
});

test('kuromojin がないときは、終了コード 8 で、パッケージが動かない理由を出す', () => {
  const s = stage(change({ 追加と変更: [REQUEST] }));
  fs.rmSync(path.join(s.root, 'skill/.tools/node_modules/kuromojin'), { recursive: true });
  const r = s.run('分ける');
  assert.equal(r.status, 8);
  assert.match(r.stderr, /形態素に分けられない/);
});
