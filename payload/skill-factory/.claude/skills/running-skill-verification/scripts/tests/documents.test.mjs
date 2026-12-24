#!/usr/bin/env node
// 目的: documents.mjs が、リンク切れを見つけ、辞書がないときに飛ばしたことを言うかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { brokenLinks, checkCopies } from '../documents.mjs';

test('documents.mjs の外れの一覧', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'documents-'));
  const saved = process.env.TEXTLINT_JS;
  delete process.env.TEXTLINT_JS;
  try {
    const file = path.join(dir, 'a.md');
    fs.writeFileSync(path.join(dir, 'あ.md'), '');
    fs.writeFileSync(file, '[1](%E3%81%82.md#x) [2](none.md) [3](https://example.com) [4](#x) [5](/x)');
    assert.deepEqual(brokenLinks(file), ['none.md']);
    const found = checkCopies([{ 写し: file, 調べる場所: file }, { 写し: path.join(dir, 'b.txt'), 調べる場所: path.join(dir, 'b.txt') }]);
    assert.deepEqual(found.外れ.map((x) => [x.番号, x.パス, x.確かめ]), [[1, file, 'リンク先のファイルがない: none.md']]);
    assert.equal(found.禁止語の確かめ, '飛ばした');
    assert.equal(checkCopies([]).禁止語の確かめ, '対象なし');
  } finally {
    if (saved !== undefined) process.env.TEXTLINT_JS = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
