#!/usr/bin/env node
// 目的: e2e-write.mjs の番号の振り方が、同じ項目の番号を引き継いで新しい項目に次の番号を振ることと、動作の名前がない呼び出しを終了コード 2 で止めることを確かめる
// 引数: なし
// 読むもの: ../e2e-write.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PARTS, identify, numberItems } from '../e2e-write.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-write.mjs');

test('番号の引き継ぎ', () => {
  const previous = { [PARTS]: [{ file: 'lib/a.ts', 番号: 'B002' }] };
  const data = { [PARTS]: [{ file: 'lib/new.ts' }, { file: 'lib/a.ts' }] };
  const [added, kept] = numberItems(data, previous)[PARTS];
  assert.equal(kept.番号, 'B002');
  assert.equal(added.番号, 'B003');
  // 書き方の違いだけの値は、同じ識別になる
  assert.equal(identify(PARTS, 'lib\\a.ts '), identify(PARTS, 'lib/a.ts'));
  // 元の値は変えない
  assert.equal(data[PARTS][0].番号, undefined);
});

test('動作の名前がない呼び出し', () => {
  for (const args of [[], ['ない動作']]) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /動作の名前がないか違う/);
  }
});
