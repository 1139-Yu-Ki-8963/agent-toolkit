#!/usr/bin/env node
// 目的: find-unanswered-items.mjs が、有効な仕様、関数、テストケースのうち、上流か下流のつながりがなく、今のハッシュ値の上流なし、下流なしの承認も、却下も、今は決めないの答えもない記載を、すべて見つけ、答えのある記載を数えず、候補を pending の表に 1 回だけ書くことを確かめる
// 引数: なし
// 読むもの: ../find-unanswered-items.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contentHash, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { findUnansweredItems, insertUnansweredPending } from '../仕様台帳.mjs';
import { prepare } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';

const tmp = tmpDir('find-unanswered-items-');
try {
  const work = path.join(tmp, 'work');
  prepare(path.join(tmp, 'p'), work, 'link');
  const db = openLedger(path.join(work, 'spec.db'));
  const keyOf = (xs) => xs.map((x) => `${x.side}:${x.key}:${x.down}`);
  const all = findUnansweredItems(db);
  // 下流につながらない上流の記載、上流につながらない下流の記載(関数、テストケースを含む)が、すべて入る
  assert.ok(keyOf(all).includes('up:REQ-0003:基本設計'), '基本設計につながらない要件');
  assert.ok(keyOf(all).includes('down:BD-0004:基本設計'), '上流の要件につながらない基本設計');
  assert.ok(keyOf(all).includes('down:src/loan.ts::findBook:コード'), '上流の詳細設計につながらない関数');
  assert.ok(all.some((x) => x.side === 'down' && x.down === '単体テスト'), '番号のない単体テスト');
  assert.ok(all.every((x) => x.fp && x.doc), '記載ごとに、指紋と場所を持つ');
  const n0 = all.length;
  // 今の指紋の「下流なし」の承認を持つ記載は、数えない。指紋が違う承認は、聞き直しの候補が持つので、数えない
  const req3 = all.find((x) => x.key === 'REQ-0003' && x.down === '基本設計');
  db.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval) VALUES('REQ-0003', '基本設計', ?)").run(req3.fp);
  assert.equal(findUnansweredItems(db).length, n0 - 1);
  db.prepare("UPDATE no_downstream SET fp_at_approval = 'ちがう' WHERE no = 'REQ-0003'").run();
  assert.equal(findUnansweredItems(db).length, n0 - 1, '指紋の違う承認は、聞き直しの候補が持つ');
  db.prepare("DELETE FROM no_downstream WHERE no = 'REQ-0003'").run();
  // 今の指紋の却下を持つ記載は、数えない
  db.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash) VALUES('下流なし却下', 'x', '2026-01-01', '却下する', ?)").run(contentHash('下流なし', 'REQ-0003', req3.fp, '基本設計'));
  assert.equal(findUnansweredItems(db).length, n0 - 1);
  // 今は決めないの答え(pending の行)を持つ記載は、数えない
  db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('上流なしの案', 'コード', NULL, NULL, 'src/loan.ts::findBook', '質問', '{\"deferred\":true}')").run();
  assert.ok(!keyOf(findUnansweredItems(db)).includes('down:src/loan.ts::findBook:コード'));
  db.prepare('DELETE FROM pending').run();
  // 候補を pending の表に書く: 下流なしの案と上流なしの案。同じ記載を 2 回書かない
  const written = insertUnansweredPending(db);
  const rows = db.prepare('SELECT kind, col, up_no, down_no, detail FROM pending').all();
  assert.equal(rows.length, written);
  assert.ok(rows.every((r) => (r.kind === '下流なしの案' && r.up_no && !r.down_no) || (r.kind === '上流なしの案' && r.down_no && !r.up_no)));
  assert.ok(rows.every((r) => JSON.parse(r.detail).組 === null));
  assert.equal(insertUnansweredPending(db), 0, '書いた記載は、もう一度書かない');
  assert.equal(findUnansweredItems(db).length, 0, '候補にした記載は、答えを待つ候補として数え、答えのない記載には数えない');
  db.close();
  console.log('find-unanswered-items.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
