#!/usr/bin/env node
// 目的: decide-marks.mjs が、疎通の記号の全場合(疎通あり、抜け、書かないと承認済み、承認のあとの変更、問い合わせ中、消えた仕様、たどれない欄)の重さを固定の SQL だけで決め、たどれない欄の左に ✕ があり、AI の出力を読む箇所を持たないことを確かめる
// 引数: なし
// 読むもの: ../decide-marks.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLS, MARK_SQL, decideMarks, markOf, needCheck, summarize } from '../../../共通/scripts/台帳の部品.mjs';
import { buildMarksScenario, tmpDir } from './ledger-fixture.mjs';

const tmp = tmpDir('decide-marks-');
try {
  const { db, expected } = buildMarksScenario(path.join(tmp, 'a.db'));
  const marks = decideMarks(db);
  // 受入条件 3: 要件ごとに、6 列の重さが期待どおり
  assert.equal(marks.size, Object.keys(expected).length);
  for (const [req, want] of Object.entries(expected)) assert.deepEqual(marks.get(req), want, `${req} の 6 列(${COLS.join('、')})`);
  // 受入条件 3: 空の欄(たどれない欄)は、同じ行の左の列に ✕ がある欄だけ
  for (const [req, a] of marks) a.forEach((s, i) => { if (markOf(s) === '') assert.ok(a.slice(0, i).some(needCheck), `${req} の ${COLS[i]} が空なのに、左に ✕ がない`); });
  // 印は 3 つのどれか
  for (const a of marks.values()) for (const s of a) assert.ok(['●', '−', '✕', ''].includes(markOf(s)));
  assert.equal(markOf(0), '−', '書かないと承認済みは − で、● と分ける');
  assert.equal(markOf(6), '対象外');
  assert.equal(markOf(3), '✕');
  assert.equal(markOf(2), '✕');
  assert.equal(markOf(5), '');
  // 受入条件 9 の件数: 要確認と仕様
  assert.deepEqual(summarize(marks), { 要確認: 9, 仕様: 12 });
  // 同じ DB なら、何度決めても同じ(固定の SQL だけで決める)
  assert.deepEqual([...decideMarks(db)], [...marks]);
  // 問い合わせの行を消すと、問い合わせ中の欄は疎通ありに戻る。承認の指紋が今と同じなら、変更の欄も疎通ありに戻る
  db.prepare('DELETE FROM pending').run();
  assert.deepEqual(decideMarks(db).get('REQ-0008'), [1, 1, 1, 1, 1, 1]);
  db.prepare("UPDATE req_basic_link SET bd_fp = (SELECT fp FROM basic_design WHERE spec_no = 'BD-0005') WHERE req = 'REQ-0007'").run();
  assert.deepEqual(decideMarks(db).get('REQ-0007'), [1, 1, 1, 1, 1, 1]);
  // 「書かない」の承認は、承認したときの要件の指紋が今と違うと使わず ✕ になる
  db.prepare("UPDATE no_downstream SET fp_at_approval = 'x' WHERE no = 'REQ-0003'").run();
  assert.deepEqual(decideMarks(db).get('REQ-0003'), [4, 5, 5, 5, 5, 1]);
  // 問い合わせ中は、たどれない欄(5)も ✕ にする
  db.prepare("INSERT INTO pending(kind, col, req, question) VALUES('つながりの案', '詳細設計', 'REQ-0002', '案')").run();
  assert.equal(decideMarks(db).get('REQ-0002')[1], 2);
  // 列 state が「端の仕様を削除」のつながりは、疎通に数えない
  db.prepare("UPDATE req_basic_link SET state = '端の仕様を削除' WHERE req = 'REQ-0001'").run();
  assert.deepEqual(decideMarks(db).get('REQ-0001').slice(0, 3), [4, 5, 5], '基本設計の列は抜け、下流はたどれない');
  db.prepare("UPDATE req_basic_link SET state = '有効' WHERE req = 'REQ-0001'").run();
  db.prepare("UPDATE detail_code_link SET state = '端の仕様を削除' WHERE dd = 'DD-00001'").run();
  assert.equal(decideMarks(db).get('REQ-0001')[2], 4, 'コードの列は、有効なつながりがないので抜け');
  db.close();

  // 「書かない」の承認は、単体テスト、結合テスト、総合テストの列でも − になる
  {
    const { db: d2 } = buildMarksScenario(path.join(tmp, 'b.db'));
    const approve = (no, layer, table) => d2.prepare(`INSERT INTO no_downstream(no, layer, fp_at_approval, approved_by, approved_at, approval_id) SELECT spec_no, ?, fp, '鈴木', '2026-12-01', NULL FROM ${table} WHERE spec_no = ?`).run(layer, no);
    approve('REQ-0002', '総合テスト', 'requirement');
    assert.equal(decideMarks(d2).get('REQ-0002')[5], 0);
    d2.prepare("DELETE FROM test_case WHERE test_key IN ('i1', 'u1')").run();
    approve('BD-0001', '結合テスト', 'basic_design');
    approve('DD-00001', '単体テスト', 'detailed_design');
    assert.deepEqual(decideMarks(d2).get('REQ-0001'), [1, 1, 1, 0, 0, 1]);
    // 基本設計へのつながりがある要件では、「基本設計を書かない」の古い承認を下流に引き継がない
    approve('REQ-0001', '基本設計', 'requirement');
    assert.deepEqual(decideMarks(d2).get('REQ-0001').slice(0, 2), [1, 1]);
    d2.close();
  }
  // 読んだファイルが 1 本もない工程は対象外(6)で、要確認に数えない
  {
    const { db: d3 } = buildMarksScenario(path.join(tmp, 'c.db'));
    d3.prepare("DELETE FROM source_file WHERE layer = '結合テスト'").run();
    const m = decideMarks(d3);
    for (const a of m.values()) assert.equal(a[4], 6);
    // 読めなかったファイルだけの工程も対象外。コードがない工程では、単体テストの抜けを単体テストの列で数える
    d3.prepare("UPDATE source_file SET status = '読めなかった' WHERE layer = 'コード'").run();
    assert.deepEqual(decideMarks(d3).get('REQ-0006'), [1, 1, 6, 4, 6, 1]);
    // 上流の工程がない下流の欄は、たどれないの空のままで、✕ にしない
    d3.prepare("DELETE FROM source_file WHERE layer = '基本設計'").run();
    d3.prepare('DELETE FROM req_basic_link').run();
    assert.deepEqual(decideMarks(d3).get('REQ-0001'), [6, 5, 6, 5, 6, 1]);
    // 「同じ仕様か」の問い合わせは、置く列が対象外でも、残る最初の列に出す
    assert.equal(decideMarks(d3).get('REQ-0008')[1], 2);
    d3.close();
  }

  // 受入条件 4: 印を決める SQL が decide-marks.mjs にあり、ファイルと引数と AI の出力を読む箇所がない。SQL は文字を組み立てず、プレースホルダを使わない固定の文である
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/台帳の部品.mjs'), 'utf8').split('// ======== decide-marks')[1].split('// ======== ')[0];
  for (const word of ['readFileSync', 'JSON.parse', 'process.argv', 'process.env', 'fetch(', 'child_process']) assert.ok(!src.includes(word), `decide-marks.mjs が ${word} を持たない`);
  assert.ok(MARK_SQL.length >= 6 && MARK_SQL.every((s) => s.startsWith('CREATE TEMP VIEW') && !s.includes('${')));
  assert.ok(src.includes('CREATE TEMP VIEW') && src.includes('v_mark_e2e'));
  console.log('decide-marks.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
