#!/usr/bin/env node
// 目的: read-current-entries.mjs が、前の回の行を残して run に今の回を 1 行足し、仕様のテーブル(requirement、basic_design、detailed_design)を変えず、新しい番号を振らず、今の記載を文の指紋、文書の番号、同じ見出しの 1 件と 1 件の組の順に仕様と結び付け(組は問い合わせ中にする)、番号でつなぎ直しても人が承認したつながりを残し、読めない拡張子を読めなかった資料に残して止まらず、要件の記載が 0 件のときは spec.db を変えずに終了コード 1 で止まることを確かめる
// 引数: なし
// 読むもの: ../read-current-entries.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { readInquiries } from '../仕様台帳の検査.mjs';
import { approveLink, buildBaseline, inputArgs, runScript } from './pipeline-helper.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('read-current-entries', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('read-current-entries-');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const edit = (root, rel, from, to) => {
  const f = path.join(root, rel);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes(from), `${rel} に ${from} がある`);
  // 今の文書やコードを前の回と違う中身にするために、文の 1 か所だけを置き換える
  fs.writeFileSync(f, t.replace(from, to));
};
// 表の名前ごとに固定した SQL の文字列(文字を組み立てた SQL を使わない)。検査の前と後の中身を文字のまま比べられるように、仕様の番号の順に並べる
const SPEC_TABLE_SQL = ['SELECT * FROM requirement ORDER BY spec_no', 'SELECT * FROM basic_design ORDER BY spec_no', 'SELECT * FROM detailed_design ORDER BY spec_no'];
const rows = (db, sql) => db.prepare(sql).all().map((x) => ({ ...x }));
const read = (specDir, root, env) => runScript('read-current-entries.mjs', [specDir, ...inputArgs(root), '--overwrite'], env);
try {
  // 変えない入力: 今の回が 1 行増え、前の回の行が残り、仕様のテーブルが変わらず、疎通の記号の元になる結び付けがすべての記載に付く
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  const dbFile = buildBaseline(root, spec);
  const before = openLedger(dbFile);
  const specSnap = SPEC_TABLE_SQL.map((sql) => JSON.stringify(rows(before, sql)));
  // 検査の前と後の中身を文字のまま比べられるように、キーと回の番号の順に並べる
  const nums = JSON.stringify(rows(before, 'SELECT * FROM db_meta ORDER BY key'));
  const runBefore = rows(before, 'SELECT * FROM run ORDER BY run_id');
  assert.equal(runBefore.length, 1);
  before.close();
  const r1 = read(spec, root);
  assert.equal(r1.status, 0, r1.stderr);
  const out = JSON.parse(r1.stdout).今の回;
  assert.equal(out.回の番号, 2);
  assert.deepEqual(out.工程ごとの読んだ件数, { 要件: 7, 基本設計: 4, 詳細設計: 3, コード: 3, 単体テスト: 2, 結合テスト: 1, 総合テスト: 1, 読めなかった資料: 2 });
  assert.equal(out.読めなかった資料の件数, 2);
  const db = openLedger(dbFile);
  // 検査の前の回が 1 行目に来るように、回の番号の順に並べる
  const runAfter = rows(db, 'SELECT * FROM run ORDER BY run_id');
  assert.equal(runAfter.length, 2, '回が 1 行増える');
  assert.deepEqual(runAfter[0], runBefore[0], '前の回の行が残る');
  assert.equal(JSON.parse(runAfter[1].reading_config).読んだ件数.要件, 7, '読んだ件数が回のテーブルにある');
  assert.equal(JSON.parse(runAfter[1].reading_config).文書の番号の形, '[A-Z]{1,4}-[0-9]{1,5}', '読み方も残る');
  assert.deepEqual(SPEC_TABLE_SQL.map((sql) => JSON.stringify(rows(db, sql))), specSnap, '仕様のテーブルを変えない(新しい番号を振らない)');
  // 検査の前の中身と文字のまま比べられるように、同じキーの順に並べる
  assert.equal(JSON.stringify(rows(db, 'SELECT * FROM db_meta ORDER BY key')), nums, '番号の採番の値を変えない');
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM entry_now WHERE spec_no IS NULL')[0].n, 0, 'すべての記載が、仕様に結び付く');
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM pending')[0].n, 0);
  assert.equal(rows(db, "SELECT COUNT(*) AS n FROM source_file WHERE status = '読めなかった'")[0].n, 2, '.docx と .py は読めなかった資料に残る');
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM test_case WHERE ref_no IS NOT NULL')[0].n, 3, '番号を書いたテストは、番号でつなぎ直される');
  db.close();
  // フォルダの中の並びは OS で変わり得るので、名前の順に並べて比べる
  assert.deepEqual(fs.readdirSync(spec).sort(), ['spec.db'], '一時のファイルを残さない');

  // 文書の番号が同じ記載は、文が変わっても同じ仕様になる。同じ見出しの 1 件と 1 件の組は、問い合わせ中になる。消えた記載は結び付かず、新しい記載は番号を持たない
  edit(root, 'docs/要件/貸出業務.md', '貸出期間は 14 日とする', '貸出期間は 21 日とする');
  edit(root, 'docs/要件/貸出業務.md', '延滞した会員には、延滞した日数の分だけ、貸出を止める。', '延滞した会員には、延滞した日数の 2 倍の期間、貸出を止める。');
  edit(root, 'docs/要件/貸出業務.md', '| R-04 | 貸出の履歴を、会員が自分で見られる | 画面は別に決める |\n', '');
  fs.appendFileSync(path.join(root, 'docs/要件/貸出業務.md'), '\n## 新しい節\n\n- 寄贈の本を受け付ける\n');
  const r2 = read(spec, root);
  assert.equal(r2.status, 0, r2.stderr);
  const db2 = openLedger(dbFile);
  assert.equal(rows(db2, 'SELECT COUNT(*) AS n FROM run')[0].n, 3);
  const e = (text) => db2.prepare('SELECT spec_no, doc_no FROM entry_now WHERE text LIKE ?').get(text) ?? null;
  assert.equal(JSON.stringify(e('R-02 | 貸出期間は 21 日%')), JSON.stringify({ spec_no: 'REQ-0002', doc_no: 'R-02' }), '文が変わっても、文書の番号が同じなら同じ仕様');
  const pend = rows(db2, "SELECT kind, col, req, up_no FROM pending WHERE kind = '同じ仕様か'");
  assert.deepEqual(pend, [{ kind: '同じ仕様か', col: '基本設計', req: 'REQ-0007', up_no: 'REQ-0007' }], '同じ見出しの 1 件と 1 件の組の問い合わせ');
  // 問い合わせの中身は、文を持たず、番号で元の表の行を指す。形に合わない中身と、ない行を指す中身では、直し方を出して止まる
  const asked = db2.prepare("SELECT detail FROM pending WHERE kind = '同じ仕様か'").get().detail;
  const newEntry = db2.prepare("SELECT entry_id FROM entry_now WHERE text LIKE '延滞した会員には%'").get().entry_id;
  assert.deepEqual({ ...JSON.parse(asked), form: '' }, { layer: '要件', form: '', prev: [{ spec_no: 'REQ-0007' }], cur: [{ entry_id: newEntry }] });
  assert.equal(readInquiries(db2).size, 1);
  const setDetail = db2.prepare("UPDATE pending SET detail = ? WHERE kind = '同じ仕様か'");
  const broken = (change) => { const d = JSON.parse(asked); change(d); return JSON.stringify(d); };
  for (const [detail, reason] of [
    [null, '/0'],
    ['{', 'JSON として読めない'],
    [broken((d) => { d.cur = []; }), '/0/cur'],
    [broken((d) => { d.cur[0].text = '写した文'; }), '/0/cur/0'],
    [broken((d) => { d.prev[0].spec_no = 'REQ-9999'; }), '仕様 REQ-9999 が要件の表にない'],
    [broken((d) => { d.cur[0].entry_id = 99999; }), '記載 99999 が今の記載の表にない'],
  ]) {
    setDetail.run(detail);
    assert.throws(() => readInquiries(db2), (e) => e.reason.includes('の中身が形に合わない(') && e.reason.includes(reason), String(detail));
  }
  setDetail.run(asked);
  assert.equal(rows(db2, 'SELECT COUNT(*) AS n FROM entry_now WHERE spec_no IS NULL')[0].n, 2, '変わったかもしれない組の新しい側と、新しい節の記載は、番号を持たない');
  assert.equal(rows(db2, 'SELECT COUNT(*) AS n FROM requirement')[0].n, 7, '新しい番号を振らない');
  assert.equal(rows(db2, "SELECT status FROM requirement WHERE spec_no = 'REQ-0004'")[0].status, '有効', '仕様のテーブルの状態も変えない(消えた仕様は、temp の表の側で孤立にする)');
  assert.equal(rows(db2, "SELECT COUNT(*) AS n FROM entry_now WHERE spec_no = 'REQ-0004'")[0].n, 0, '消えた記載は、結び付く記載を持たない');
  db2.close();

  // 人が承認したつながりは、番号でつなぎ直しても残り、番号のつながりと重ならない
  const root3 = path.join(tmp, 'p3');
  writeLoanSample(root3);
  const spec3 = path.join(tmp, 'spec3');
  const dbFile3 = buildBaseline(root3, spec3);
  assert.equal(approveLink(dbFile3, 'req_basic_link', 'REQ-0001', 'BD-0001'), 1);
  assert.equal(approveLink(dbFile3, 'detail_code_link', 'DD-00001'), 1);
  assert.equal(read(spec3, root3).status, 0);
  const db3 = openLedger(dbFile3);
  assert.deepEqual(rows(db3, "SELECT origin FROM req_basic_link WHERE req = 'REQ-0001' AND bd = 'BD-0001'"), [{ origin: '承認' }]);
  assert.deepEqual(rows(db3, "SELECT origin FROM detail_code_link WHERE dd = 'DD-00001'"), [{ origin: '承認' }]);
  db3.close();

  // 異常: 要件の記載が 0 件のときは、spec.db を変えずに終了コード 1 で止まる
  const empty = path.join(tmp, 'empty');
  put(empty, 'docs/基本設計/a.md', '# 設計\n\n- 設計の文\n');
  put(empty, 'src/a.ts', 'export function a() {\n}\n');
  put(empty, 'tests/unit/a.test.ts', "test('a', () => {\n});\n");
  const hash = sha(dbFile3);
  const none = read(spec3, empty);
  assert.equal(none.status, 1);
  // 文の途中に入る、流すたびに変わるパスを、どの文字でもよいことにして探す
  assert.match(none.stderr, /理由: 今の文書に要件の記載がない\(.*docs\)/);
  assert.ok(none.stderr.includes('ユーザーが次にすること: '), none.stderr);
  assert.equal(sha(dbFile3), hash, '止まったときは、今の回を spec.db に残さない');
  // フォルダの中の並びは OS で変わり得るので、名前の順に並べて比べる
  assert.deepEqual(fs.readdirSync(spec3).sort(), ['spec.db'], '止まったときも、一時のファイルを残さない');
  // 異常: フォルダを読めない、spec.db がない、spec.db の版が違う
  const noDir = read(spec3, path.join(tmp, 'ない'));
  assert.equal(noDir.status, 1);
  assert.ok(noDir.stderr.includes('理由: 今の文書、コード、テストを読めない('), noDir.stderr);
  assert.equal(sha(dbFile3), hash);
  assert.equal(read(path.join(tmp, '空の仕様管理'), root3).status, 1);
  // 異常: node:sqlite を使えない版、引数の誤り
  assert.equal(read(spec3, root3, { SPEC_LEDGER_NO_SQLITE: '1' }).status, 5);
  // --overwrite がないときは、書かずに終了コード 4 で spec.db のパスを出す
  {
    const before = fs.readFileSync(path.join(spec3, 'spec.db'));
    const asked = runScript('read-current-entries.mjs', [spec3, ...inputArgs(root3)]);
    assert.equal(asked.status, 4);
    assert.equal(asked.stdout.trim(), path.join(spec3, 'spec.db'));
    assert.deepEqual(fs.readFileSync(path.join(spec3, 'spec.db')), before);
  }
  assert.equal(runScript('read-current-entries.mjs', []).status, 2);
  assert.equal(runScript('read-current-entries.mjs', [spec3, '--docs', 'a']).status, 2);
  console.log('read-current-entries.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
