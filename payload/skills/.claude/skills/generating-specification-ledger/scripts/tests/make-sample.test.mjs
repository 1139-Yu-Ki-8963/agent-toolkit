#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダの 仕様管理/ に spec.db、spec.sql、仕様管理票.html を書き、何度流しても同じ中身で、日時を持たず、承認した人の名前に、決まった文字列だけを持つことと、引数の誤りで終了コード 2、node:sqlite を使えない版で終了コード 5、書けないフォルダで終了コード 1 になることを確かめる
// 引数: なし
// 読むもの: ../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SCRIPTS } from './pipeline-helper.mjs';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('make-sample の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('make-sample-');
try {
  const run = (...args) => spawnSync(process.execPath, [path.join(SCRIPTS, 'make-sample.mjs'), ...args], { encoding: 'utf8' });
  const a = run(path.join(tmp, 'a'));
  assert.equal(a.status, 0, a.stderr);
  assert.equal(run(path.join(tmp, 'b')).status, 0);
  const again = run(path.join(tmp, 'a'));
  assert.equal(again.status, 0, `同じフォルダに 2 回目を流しても、正常に終わる: ${again.stderr}`);
  const names = ['spec.db', 'spec.sql', '仕様管理票.html'];
  for (const n of names) {
    assert.ok(fs.readFileSync(path.join(tmp, 'a', '仕様管理', n)).equals(fs.readFileSync(path.join(tmp, 'b', '仕様管理', n))), `${n} は、流すたびに同じ中身`);
  }
  const sql = fs.readFileSync(path.join(tmp, 'a', '仕様管理', 'spec.sql'), 'utf8');
  assert.ok(sql.includes("INSERT INTO requirement VALUES('REQ-0001'"));
  assert.ok(sql.includes('見本の日時'), '日時の欄は、決まった文字列');
  assert.ok(!/[0-9]{4}-[0-9]{2}-[0-9]{2}T/.test(sql), '日時を持たない');
  const sample = openLedger(path.join(tmp, 'a', '仕様管理', 'spec.db'));
  assert.deepEqual(sample.prepare('SELECT DISTINCT approved_by AS n FROM approval').all().map((x) => x.n), ['見本の承認者'], '承認した人の名前は、決まった文字列');
  sample.close();
  assert.ok(!sql.includes(tmp), '一時フォルダのパスを持たない');
  const html = fs.readFileSync(path.join(tmp, 'a', '仕様管理', '仕様管理票.html'), 'utf8');
  assert.ok(html.includes('要確認 4 件(仕様 8 件)'), '見本は、要確認の行と、要確認でない行を持つ');
  // 欄の状態(●、−、✕、空、問い合わせ中)がすべて見本にあること
  const data = JSON.parse(/<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(html)[1]);
  for (const sev of [0, 1, 4, 5]) assert.ok(data.rows.some((r) => r[4].includes(sev)), `欄の重さ ${sev} が見本にある`);
  assert.ok(html.includes('問い合わせ中'), '見本は、問い合わせ中を持つ');
  assert.ok(fs.readFileSync(path.join(tmp, 'a', '総合テストが対象外', '仕様管理票.html'), 'utf8').includes('この工程のファイルがないため、対象外'));
  for (const n of ['仕様管理票を作りました.txt', '承認の候補を組に分けました.txt']) {
    const text = fs.readFileSync(path.join(tmp, 'a', n), 'utf8');
    assert.ok(text.startsWith('**') && !text.includes(tmp), `${n} は、チャットの表示の見本で、一時フォルダのパスを持たない`);
  }
  const old = spawnSync(process.execPath, [path.join(SCRIPTS, 'make-sample.mjs'), path.join(tmp, 'd')], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NO_SQLITE: '1' } });
  assert.equal(old.status, 5, old.stderr);
  fs.writeFileSync(path.join(tmp, 'file'), 'x');
  assert.equal(run(path.join(tmp, 'file')).status, 1, 'フォルダを作れないとき');
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'c'), 'x').status, 2);
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
