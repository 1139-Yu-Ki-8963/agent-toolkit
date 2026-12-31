#!/usr/bin/env node
// 目的: scripts/make-sample.mjs が、見本を毎回同じ中身で書くかを確かめる
// 引数: なし
// 読むもの: scripts/make-sample.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeStage } from './stage.mjs';

test('4 つの見本を、2 回とも同じ中身で書く', () => {
  const s = makeStage();
  const names = ['linter/ai-words-dict.json', 'linter/.textlintrc.json', '.claude/settings.json', '禁止語の一覧.txt'];
  const texts = ['a', 'b'].map((d) => {
    const r = s.call('make-sample', [path.join(s.root, d)]);
    assert.equal(r.status, 0, r.stderr);
    return names.map((n) => fs.readFileSync(path.join(s.root, d, n), 'utf8'));
  });
  assert.deepEqual(texts[0], texts[1]);
  assert.match(texts[0][3], /2 語、2 項目/);
  assert.equal(s.call('make-sample', []).status, 2);
});
