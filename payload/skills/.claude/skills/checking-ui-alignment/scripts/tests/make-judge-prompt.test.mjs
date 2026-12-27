#!/usr/bin/env node
// 目的: make-judge-prompt.mjs のテスト。指示文に、すべての候補と写真のパスが入ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../make-judge-prompt.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { runScript, sampleRoot } from './fixture.mjs';

test('候補の番号と写真のパスを持ち、空欄が残らない', { skip: AJV_SKIP }, async (t) => {
  const { tmp, found } = await sampleRoot(t);
  assert.equal(runScript('make-judge-prompt.mjs', '--tmp', tmp).code, 0);
  const text = fs.readFileSync(path.join(tmp, '判定者の指示文.md'), 'utf8');
  for (const c of found.候補) assert.ok(text.includes(`- 番号 ${c.番号}: `));
  assert.ok(!text.includes('<候補の一覧>'));
  assert.ok(text.includes(path.join(tmp, '写真', 'S1-1-1440-1-2.png')));
  assert.match(text, /案 1 幅 1440px は左端 8px/);
});
