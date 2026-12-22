#!/usr/bin/env node
// 目的: check-written-setting.mjs が、書いた設定が一時フォルダの中のファイルと同じときは合格にし、違うときと引数が足りないときは止まることを確かめる
// 引数: なし
// 読むもの: ../check-written-setting.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { runScript } from './pipeline-helper.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';

test('check-written-setting', () => {
  const tmp = tmpDir('check-written-setting-');
  try {
    const work = path.join(tmp, 'work');
    const ledger = path.join(tmp, 'ledger');
    const run = () => runScript('check-written-setting.mjs', [work, ledger]).status;
    assert.equal(run(), 0, '書く設定がないときは合格');
    put(work, '文書の読み方の設定.json', '{}\n');
    assert.equal(run(), 1, '書いていないときは不合格');
    put(ledger, '文書の読み方の設定.json', '{ }\n');
    assert.equal(run(), 1, '違う中身は不合格');
    put(ledger, '文書の読み方の設定.json', '{}\n');
    assert.equal(run(), 0);
    assert.equal(runScript('check-written-setting.mjs', []).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
