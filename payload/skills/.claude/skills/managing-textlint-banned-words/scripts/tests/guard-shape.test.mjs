#!/usr/bin/env node
// 目的: scripts/guard-shape.mjs が、形の外れと書けない場所で、理由と次にすることを持って止まるかを確かめる
// 引数: なし
// 読むもの: scripts/guard-shape.mjs、references/変更の内容.schema.json
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { readJson, readShaped, shapeProblems, Stop, writeShaped, writeText } from '../guard-shape.mjs';
import { change, makeStage } from './stage.mjs';

const stopped = (code) => (e) => e instanceof Stop && e.code === code && e.next.length > 0;
test('形に合う JSON は読み書きでき、外れは 1 で止まる', { skip: AJV_SKIP }, () => {
  const s = makeStage();
  const file = path.join(s.root, 'a.json');
  assert.deepEqual(shapeProblems('変更の内容', change()), []);
  writeShaped('変更の内容', file, change());
  assert.deepEqual(readShaped('変更の内容', file), change());
  assert.throws(() => writeShaped('変更の内容', file, {}), stopped(1));
});
test('ないファイルは null、JSON でないファイルと書けない場所は 5', () => {
  const s = makeStage();
  assert.equal(readJson(path.join(s.root, 'none.json')), null);
  const bad = s.put('bad.json', '{');
  assert.throws(() => readJson(bad), stopped(5));
  assert.throws(() => writeText(path.join(bad, 'x.json'), 'x'), stopped(5));
});
