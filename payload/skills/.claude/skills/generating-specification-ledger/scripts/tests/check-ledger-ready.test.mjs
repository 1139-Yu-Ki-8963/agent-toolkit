#!/usr/bin/env node
// 目的: check-ledger-ready.mjs が、人の答えがない項目(承認したときの両端の指紋が今と違い聞き直しの答えもないつながり、答えのない記載、答えを待つ候補)が 1 件でもあれば外れの一覧を返し、すべてに答えたあとは 0 件を返すことを確かめる
// 引数: なし
// 読むもの: ../check-ledger-ready.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../ledger-db.mjs';
import { findOpenItems } from '../check-ledger-ready.mjs';
import { answerAll, prepare } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('check-ledger-ready の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-ledger-ready-');
try {
  const work = path.join(tmp, 'work');
  prepare(path.join(tmp, 'p'), work, 'link');
  // 答えのない記載がある間は、外れる
  let db = openLedger(path.join(work, 'spec.db'));
  const open0 = findOpenItems(db);
  assert.equal(open0.length, 1);
  assert.ok(open0[0].includes('上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載が'));
  db.close();
  // すべてに答えると、0 件
  answerAll(work);
  db = openLedger(path.join(work, 'spec.db'));
  assert.deepEqual(findOpenItems(db), []);
  // 承認したつながりの端の指紋が今と違うのに、聞き直しの答えがないときは、外れる
  db.prepare("UPDATE req_basic_link SET origin = '承認', req_fp = 'ちがう' WHERE req = 'REQ-0001' AND bd = 'BD-0001'").run();
  const open1 = findOpenItems(db);
  assert.equal(open1.length, 1);
  assert.ok(open1[0].includes('聞き直しの答えも、今は決めないの答えもない承認(つながり、上流なし、下流なし)が 1 件ある(REQ-0001 と BD-0001)'), open1[0]);
  // 今は決めないの答えがあれば、通る
  db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('聞き直し', NULL, NULL, 'REQ-0001', 'BD-0001', '質問', ?)").run(JSON.stringify({ deferred: true, 元: { 表: 'req_basic_link', 上流: 'REQ-0001', 下流: 'BD-0001' } }));
  assert.deepEqual(findOpenItems(db), []);
  // 答えを待つ候補が残るときは、外れる
  db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('つながりの案', '基本設計', 'REQ-0003', 'REQ-0003', 'BD-0004', '質問', '{}')").run();
  const open2 = findOpenItems(db);
  assert.equal(open2.length, 1);
  assert.ok(open2[0].includes('答えを待つ候補が 1 件ある'), open2[0]);
  db.close();
  console.log('check-ledger-ready.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
