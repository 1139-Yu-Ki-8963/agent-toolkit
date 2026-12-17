#!/usr/bin/env node
// 目的: written-files-list.mjs が、一覧の JSON がないときに空を返し、追加したパスを 1 回だけ控えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の written-files-list.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readWritten, addWritten } from '../written-files-list.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'written-files-list-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('ないときは空で、追加したパスを 1 回だけ控える', () => {
  const list = path.join(tmp, 'list.json');
  assert.deepEqual(readWritten(list), []);
  addWritten(list, ['a.ts', 'b.ts']);
  addWritten(list, ['a.ts', 'c.ts']);
  assert.deepEqual(readWritten(list), ['a.ts', 'b.ts', 'c.ts']);
});

test('一覧の JSON が、空でない文字列の配列でないときは、読まずに投げる', () => {
  const list = path.join(tmp, 'bad.json');
  for (const bad of ['{}', '["a", 1]', '["a", ""]']) {
    fs.writeFileSync(list, bad);
    assert.throws(() => readWritten(list), /空でない文字列の配列でない/, bad);
  }
});
