#!/usr/bin/env node
// 目的: link-by-number.mjs が、基本設計と詳細設計の文が書いた上流の番号、コードの関数の直前のコメント `// @impl DD-00001`、単体テストの名前の `[DD-00001]`、結合テストの名前の `[BD-0001]`、総合テストの名前の `[REQ-0001]` を、仕様の番号を先に、文書の番号をそのあとに当てて、つながりの表に書き、当たらない番号と、文書の番号が 2 件以上に当たる番号と、自分の文書の番号と、消えた仕様の番号を、つなぎにせず、実行のたびに番号でつないだつながりだけを作り直し、人が承認したつながりを変えないことを確かめる
// 引数: なし
// 読むもの: ../link-by-number.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_READING, addRun, createLedger, fingerprint, insertSpec, setSpecStatus } from '../../../共通/scripts/台帳の部品.mjs';
import { linkByNumber } from '../仕様台帳.mjs';
import { runScript, prepare } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';

const tmp = tmpDir('link-by-number-');
try {
  // 小さい見本: 番号でつながる
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'assign');
  const r = runScript('link-by-number.mjs', [work]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 要件と基本設計: 3, 基本設計と詳細設計: 3, 詳細設計とコード: 2, 詳細設計と単体テスト: 1, 基本設計と結合テスト: 1, 要件と総合テスト: 1 });
  // 同じ入力で流し直しても、同じ件数で、行が重ならない
  assert.deepEqual(JSON.parse(runScript('link-by-number.mjs', [work]).stdout), JSON.parse(r.stdout));

  // 組み立てた DB で、場合ごとに確かめる
  const db = createLedger(path.join(tmp, 'b.db'));
  const run = addRun(db, JSON.stringify(DEFAULT_READING));
  const spec = (layer, no, text, doc_no = null) => insertSpec(db, layer, no, { doc_no, feature: null, doc: 'd.md', line: 1, heading: 'h', text, fp: fingerprint(text) }, run);
  spec('要件', 'REQ-0001', 'R-01 要件 1', 'R-01'); spec('要件', 'REQ-0002', 'R-02 要件 2', 'R-02');
  spec('要件', 'REQ-0003', 'R-09 要件 3(文書の番号が重なる)', 'R-09'); spec('要件', 'REQ-0004', 'R-09 要件 4(文書の番号が重なる)', 'R-09');
  spec('要件', 'REQ-0005', 'B-01 要件 5(基本設計の文書の番号と同じ文書の番号)', 'B-01');
  spec('要件', 'REQ-0006', 'R-06 消えた要件', 'R-06'); setSpecStatus(db, '要件', 'REQ-0006', '削除');
  // 仕様の番号で書く、文書の番号で書く、自分の文書の番号を上流に数えない、文書の番号が重なる、消えた仕様、当たらない番号
  spec('基本設計', 'BD-0001', 'B-01 REQ-0001 に基づく設計', 'B-01');
  spec('基本設計', 'BD-0002', 'B-02 根拠: R-02', 'B-02');
  spec('基本設計', 'BD-0003', 'B-03 根拠: R-09', 'B-03');
  spec('基本設計', 'BD-0004', 'B-04 根拠: R-06', 'B-04');
  spec('基本設計', 'BD-0005', 'B-05 根拠: DD-00001 と R-99', 'B-05');
  spec('基本設計', 'BD-0006', 'B-06 根拠: R-01 と REQ-0001 と R-02', 'B-06');
  spec('詳細設計', 'DD-00001', 'P-01 根拠: B-02', 'P-01');
  db.prepare("INSERT INTO code_symbol(sym_key, file, line, name, fp, ref_raw, ref_no) VALUES('a.ts::f', 'a.ts', 1, 'f', 'x1', 'DD-00001', NULL), ('a.ts::g', 'a.ts', 5, 'g', 'x2', 'DD-99999,REQ-0001', NULL), ('a.ts::h', 'a.ts', 9, 'h', 'x3', 'P-01', NULL)").run();
  db.prepare("INSERT INTO test_case(test_key, level, file, line, name, fp, ref_raw, ref_no) VALUES('t1', '単体', 't.ts', 1, 'a', 'y1', 'DD-00001,P-01', NULL), ('t2', '結合', 't.ts', 2, 'b', 'y2', 'DD-00001', NULL), ('t3', '総合', 't.ts', 3, 'c', 'y3', 'REQ-0001', NULL), ('t4', '総合', 't.ts', 4, 'd', 'y4', 'R-02,R-09', NULL)").run();
  const c = linkByNumber(db);
  // 期待の並びと比べるため、つながりの両端の番号の順に並べる
  const rb = db.prepare('SELECT req, bd, origin FROM req_basic_link ORDER BY bd, req').all().map((x) => `${x.req}>${x.bd}`);
  assert.deepEqual(rb, ['REQ-0001>BD-0001', 'REQ-0002>BD-0002', 'REQ-0001>BD-0006', 'REQ-0002>BD-0006'], '仕様の番号を先に、文書の番号をそのあとに当てる。自分の文書の番号(BD-0001 の B-01)、重なる文書の番号(R-09)、消えた要件(R-06)、当たらない番号(R-99)、別の工程の番号(DD-00001)は、つなぎにしない');
  assert.deepEqual(db.prepare('SELECT bd, dd FROM basic_detail_link').all().map((x) => `${x.bd}>${x.dd}`), ['BD-0002>DD-00001']);
  // つないだ時点の両端の指紋を持つ
  const l = db.prepare("SELECT * FROM req_basic_link WHERE bd = 'BD-0001'").get();
  assert.equal(l.req_fp, fingerprint('R-01 要件 1'));
  assert.equal(l.bd_fp, fingerprint('B-01 REQ-0001 に基づく設計'));
  assert.equal(l.origin, '番号');
  // コード: 詳細設計の番号だけをつなぎ、DD-99999 と、別の工程の番号と、文書の番号(詳細設計の P-01)の扱い
  // 期待の並びと比べるため、関数のキーの順に並べる
  assert.deepEqual(db.prepare('SELECT dd, sym_key FROM detail_code_link ORDER BY sym_key').all().map((x) => `${x.dd}>${x.sym_key}`), ['DD-00001>a.ts::f', 'DD-00001>a.ts::h']);
  assert.equal(db.prepare("SELECT ref_no FROM code_symbol WHERE sym_key = 'a.ts::g'").get().ref_no, null);
  // テスト: 工程ごとに、当たる工程の番号だけをつなぐ。1 つのテストが 2 つ以上の番号を書いたときは、最初の番号を ref_no に、残りを test_link に持つ
  const t = Object.fromEntries(db.prepare('SELECT test_key, ref_no FROM test_case').all().map((x) => [x.test_key, x.ref_no]));
  assert.deepEqual(t, { t1: 'DD-00001', t2: null, t3: 'REQ-0001', t4: 'REQ-0002' });
  assert.deepEqual(db.prepare('SELECT * FROM test_link').all().length, 0, '同じ番号の P-01 は、同じ仕様なので 2 本目を作らない');
  assert.equal(c.要件と総合テスト, 2);
  // 実行のたびに番号のつながりを作り直し、人が承認したつながりは変えない
  db.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES('REQ-0004', 'BD-0003', 'a', 'b', '承認', 1)").run();
  const again = linkByNumber(db);
  assert.deepEqual(again, c);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM req_basic_link').get().n, 5);
  assert.deepEqual(db.prepare("SELECT req, bd FROM req_basic_link WHERE origin = '承認'").all().map((x) => `${x.req}>${x.bd}`), ['REQ-0004>BD-0003']);
  // 承認したつながりと同じ組は、番号でつながない
  db.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES('REQ-0001', 'BD-0006', 'a', 'b', '承認', 2)").run();
  linkByNumber(db);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM req_basic_link WHERE req = 'REQ-0001' AND bd = 'BD-0006'").get().n, 1);
  // 1 つのテストが書いた 2 つの別の番号
  db.prepare("UPDATE test_case SET ref_raw = 'REQ-0001,REQ-0002' WHERE test_key = 't3'").run();
  linkByNumber(db);
  assert.deepEqual(db.prepare('SELECT spec_no, level, test_key FROM test_link').all().map((x) => `${x.spec_no}/${x.level}/${x.test_key}`), ['REQ-0002/総合/t3']);
  db.close();
  assert.equal(runScript('link-by-number.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('link-by-number.mjs', []).status, 2);
  console.log('link-by-number.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
