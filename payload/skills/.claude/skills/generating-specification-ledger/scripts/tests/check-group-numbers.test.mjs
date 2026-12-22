#!/usr/bin/env node
// 目的: check-group-numbers.mjs が、組の一覧の候補の番号が承認の候補の一覧にあるときは合格にし、ないときは外れを返すことを確かめる
// 引数: なし
// 読むもの: ../check-group-numbers.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { checkGroupNumbers } from '../check-group-numbers.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';

test('check-group-numbers', () => {
  const tmp = tmpDir('check-group-numbers-');
  try {
    put(tmp, '承認の候補の一覧.json', JSON.stringify({ 候補: [{ 候補の番号: 1 }, { 候補の番号: 2 }] }));
    assert.deepEqual(checkGroupNumbers({ 組の一覧: [{ 候補の番号: [1, 2] }] }, tmp), []);
    assert.equal(checkGroupNumbers({ 組の一覧: [{ 候補の番号: [1, 3] }] }, tmp).length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
