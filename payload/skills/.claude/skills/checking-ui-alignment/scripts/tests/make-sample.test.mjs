#!/usr/bin/env node
// 目的: make-sample.mjs のテスト。見本が 6 つでき、2 回作っても同じ中身になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../make-sample.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { runScript, tempDir } from './fixture.mjs';

test('見本を 2 回作ると、同じ中身になり、作った PC のパスを持たない', { skip: AJV_SKIP }, (t) => {
  const [a, b] = [tempDir(t), tempDir(t)];
  for (const d of [a, b]) assert.equal(runScript('make-sample.mjs', d).code, 0);
  const names = fs.readdirSync(a).sort();
  assert.equal(names.length, 6);
  for (const n of names) {
    const text = fs.readFileSync(path.join(a, n), 'utf8');
    assert.equal(text, fs.readFileSync(path.join(b, n), 'utf8'), n);
    assert.ok(!text.includes('ui-alignment-sample-'), n);
  }
});
