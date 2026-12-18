#!/usr/bin/env node
// 目的: check-inputs-unchanged.mjs が、設計の文書と仕様のトレーサビリティのフォルダが検査の前と同じときに 0、書き換わったか増えたか消えたときに 1、引数の誤りで 2 を返すかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { inspect, mkTmp, runNode } from './ledger-fixture.mjs';

test('check-inputs-unchanged.mjs は、文書と仕様のトレーサビリティの書き換えと増減を見つける', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('check-inputs-unchanged');
  try {
    const { docs, ledger, q } = inspect(tmp);
    assert.equal(runNode('check-inputs-unchanged.mjs', [q]).status, 0);
    fs.appendFileSync(path.join(docs, '要件/貸出業務.md'), '\n- 追記\n');
    assert.match(runNode('check-inputs-unchanged.mjs', [q]).stderr, /中身が変わった/);
    fs.writeFileSync(path.join(docs, '要件/貸出業務.md'), fs.readFileSync(path.join(docs, '要件/貸出業務.md'), 'utf8').replace('\n- 追記\n', ''));
    assert.equal(runNode('check-inputs-unchanged.mjs', [q]).status, 0);
    fs.writeFileSync(path.join(ledger, '仕様のトレーサビリティの報告.html'), 'x');
    assert.match(runNode('check-inputs-unchanged.mjs', [q]).stderr, /増えた/);
    fs.rmSync(path.join(ledger, '仕様のトレーサビリティの報告.html'));
    fs.rmSync(path.join(ledger, '承認の記録.json'));
    assert.match(runNode('check-inputs-unchanged.mjs', [q]).stderr, /なくなった/);
    assert.equal(runNode('check-inputs-unchanged.mjs', []).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
