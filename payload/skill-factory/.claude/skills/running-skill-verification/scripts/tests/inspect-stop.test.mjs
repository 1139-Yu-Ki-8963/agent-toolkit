#!/usr/bin/env node
// 目的: inspect-stop.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { prepared, setup, transcript } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('inspect-stop.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('inspect-stop');
  try {
    prepared(p);
    transcript(p, 'a1', '読む人は誰ですか');
    assert.equal(p.run('inspect-stop', p.tmp, 'agent-a1').status, 0);
    assert.equal(fs.readFileSync(path.join(p.tmp, '止まった文.md'), 'utf8'), '読む人は誰ですか\n');
    transcript(p, 'a2', 'x', [{ type: 'tool_use', name: 'AskUserQuestion', input: {} }]);
    assert.equal(p.run('inspect-stop', p.tmp, 'a2').status, 5);
    assert.deepEqual(p.state().残った流す担当.map((x) => [x.番号, x['流す担当の ID']]), [[1, 'a2']]);
    assert.equal(p.run('inspect-stop', p.tmp, 'none').status, 1);
    assert.equal(p.run('inspect-stop', p.tmp).status, 2);
  } finally {
    p.remove();
  }
});
