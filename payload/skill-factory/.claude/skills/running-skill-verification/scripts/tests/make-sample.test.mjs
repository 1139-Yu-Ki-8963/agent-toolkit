#!/usr/bin/env node
// 目的: make-sample.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../assets/ の、make-sample.mjs が読む型と CSS と JS
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('make-sample.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('make-sample');
  try {
    assert.equal(p.run('make-sample', path.join(p.root, 'sample')).status, 0);
    const first = fs.readFileSync(path.join(p.root, 'sample', '検証の報告.html'), 'utf8');
    assert.equal(fs.readFileSync(path.join(p.root, 'sample', '回の結果.txt'), 'utf8').split('\n').filter((l) => l.startsWith('- 書いたファイル: ')).length, 2, '書いたファイルの行も持つ');
    p.run('make-sample', path.join(p.root, 'sample2'));
    assert.equal(fs.readFileSync(path.join(p.root, 'sample2', '検証の報告.html'), 'utf8'), first, '同じ中身になる');
    assert.equal(p.run('make-sample').status, 2);
  } finally {
    p.remove();
  }
});
