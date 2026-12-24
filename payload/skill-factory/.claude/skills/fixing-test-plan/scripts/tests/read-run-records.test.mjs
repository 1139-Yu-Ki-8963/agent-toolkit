#!/usr/bin/env node
// 目的: read-run-records.mjs が、直すケースのシナリオの実行の記録から中止した step と中止の理由を取り出し、読まないケースを「なし」にすることと、読めないときと、見出し「## 中止した step」がないときに終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, run, readTmp, cleanup, RECORD } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

const prep = (c, numbers) => {
  run(c, 'read-judgment-record.mjs', c.tmp, RECORD, numbers, 'ユーザーのチャット入力にない');
  run(c, 'read-test-plan.mjs', c.tmp);
};

test('中止した実行の記録の理由を取り出し、スクリプトで確かめるケースは「なし」にする', { skip: AJV_SKIP }, () => {
  const c = setup();
  prep(c, '1、3、5');
  const r = run(c, 'read-run-records.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const v = readTmp(c, '実行の記録の中止の理由.json')['ケース'];
  assert.equal(v[0]['実行の記録'], 'なし');
  assert.equal(v[0]['なしの理由'], '確かめ方が「スクリプトで確かめる」');
  assert.deepEqual(v[1]['実行の記録'], [{ パス: 'skills/summarizing-logs/tests/2026-12-09-1030/S1-1-実行の記録.md', '中止した step': '3-1', 中止の理由: 'config/levels.json を読めない。' }]);
  assert.equal(v[2]['実行の記録'][0]['中止の理由'], '/work/S3/logs/app.log を読めない。');
});

test('中止していない実行の記録の中止の理由は「なし」', { skip: AJV_SKIP }, () => {
  const c = setup();
  fs.writeFileSync(path.join(c.runDir, 'S1-1-実行の記録.md'), '## 通った step\n1-1\n\n## チャットへの表示\nログの要約\n\n## 中止した step\nなし\n');
  prep(c, '3');
  assert.equal(run(c, 'read-run-records.mjs', c.tmp).status, 0);
  assert.equal(readTmp(c, '実行の記録の中止の理由.json')['ケース'][0]['実行の記録'][0]['中止の理由'], 'なし');
});

test('読めない実行の記録と、見出しのない実行の記録で終了コード 1', { skip: AJV_SKIP }, () => {
  const c = setup();
  prep(c, '3');
  fs.writeFileSync(path.join(c.runDir, 'S1-1-実行の記録.md'), '## 通った step\n1-1\n');
  let r = run(c, 'read-run-records.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /S1-1-実行の記録.md が、見出し「## 中止した step」と、その下の値を持たない。/);
  fs.rmSync(path.join(c.runDir, 'S1-1-実行の記録.md'));
  r = run(c, 'read-run-records.mjs', c.tmp);
  assert.match(r.stderr, /^理由: skills\/summarizing-logs\/tests\/2026-12-09-1030\/S1-1-実行の記録.md を読めない。/);
  assert.equal(run(c, 'read-run-records.mjs').status, 2);
});
