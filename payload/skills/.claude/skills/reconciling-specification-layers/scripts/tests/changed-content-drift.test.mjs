#!/usr/bin/env node
// 目的: 文が少し変わった記載と、中身が変わった関数が、承認済みのつながりの端にあるとき、検査が、ずれを 1 件ずつ数え、検査の結果の件数と、検査の指摘(SARIF)に、仕様の番号か関数の名前と、今の文書かコードのファイルと行と引用を持つ指摘として出すことを確かめる。文の指紋が同じなら同じ番号、文書の番号が同じで文の重なりが 0.5 以上なら引き継ぎ、決まらない形は「同じ仕様か」の問い合わせとする決め方が、仕様管理票を作るスキルと同じであることも確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、./pipeline-helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { approveLink, buildBaseline, reconcile, writeCleanProject } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('changed-content-drift の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('changed-content-drift-');
const edit = (root, rel, from, to) => {
  const f = path.join(root, rel);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes(from), `${rel} に ${from} がある`);
  // 今の文書やコードを前の回と違う中身にするために、文の 1 か所だけを置き換える
  fs.writeFileSync(f, t.replace(from, to));
};
const result = (out) => JSON.parse(out['check-layers.mjs'].stdout).検査の結果;
const sarifOf = (spec) => JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8')).runs[0].results.filter((r) => r.baselineState !== 'absent');
try {
  const root = path.join(tmp, 'p');
  writeCleanProject(root);
  // 文書の番号を持たない基本設計の 1 行(補足の見出しの下の箇条書き)を足す
  fs.appendFileSync(path.join(root, 'docs/基本設計/a.md'), '\n## 補足\n\n- 受付画面は、会員証のバーコードを読み取って貸出を受け付ける\n');
  const spec = path.join(tmp, '仕様管理');
  const specDb = buildBaseline(root, spec);
  // 承認済みのつながり 3 つ: 要件と基本設計(番号の行)、要件と基本設計(番号のない箇条書きの行)、詳細設計とコード
  assert.equal(approveLink(specDb, 'req_basic_link', 'REQ-0001', 'BD-0001'), 1);
  assert.equal(approveLink(specDb, 'detail_code_link', 'DD-00001'), 1);
  {
    const d = openLedger(specDb);
    const fp = (t, no) => d.prepare(`SELECT fp FROM ${t} WHERE spec_no = ?`).get(no).fp;
    assert.equal(d.prepare("SELECT text FROM basic_design WHERE spec_no = 'BD-0002'").get().text, '受付画面は、会員証のバーコードを読み取って貸出を受け付ける');
    const id = Number(d.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES('つながり', '鈴木', '2026-12-01', '承認する', 'h2', 'REQ-0001 BD-0002')").run().lastInsertRowid);
    d.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES('REQ-0001', 'BD-0002', ?, ?, '承認', ?)").run(fp('requirement', 'REQ-0001'), fp('basic_design', 'BD-0002'), id);
    d.close();
  }
  // 変えない入力では、ずれが 0 件
  const same = reconcile(root, spec);
  assert.equal(same['write-results.mjs --verify'].status, 0, same['write-results.mjs --verify'].stderr);
  assert.equal(result(same).ずれの件数, 0);
  assert.equal(sarifOf(spec).filter((r) => r.ruleId === 'spec-drift' || r.ruleId === 'spec-pending').length, 0);

  // 基本設計の 1 行(番号のない箇条書き)の文を少し変え、基本設計の番号の行(B-01)の文を少し変え、コードの 1 つの関数の中身を変える
  edit(root, 'docs/基本設計/a.md', '読み取って貸出を受け付ける', '読み取り、貸出を受け付けて記録する');
  edit(root, 'docs/基本設計/a.md', '受付画面で貸出を受け付ける。根拠: R-01', '受付画面で貸出を受け付け、期限を決める。根拠: R-01');
  edit(root, 'src/a.ts', 'return card;', 'return card.trim();');
  const changed = reconcile(root, spec);
  assert.equal(changed['write-results.mjs --verify'].status, 0, changed['write-results.mjs --verify'].stderr);
  // 検査の結果のずれの件数: 番号の行(B-01)の承認済みのつながり 1 件、関数の承認済みのつながり 1 件、番号のない箇条書きの「同じ仕様か」の問い合わせ 1 件
  assert.equal(result(changed).ずれの件数, 3);
  const found = sarifOf(spec).filter((r) => r.ruleId === 'spec-drift' || r.ruleId === 'spec-pending');
  assert.equal(found.length, 3, 'ずれは、1 件ずつ検査の指摘に出る');
  const at = (r) => r.locations[0].physicalLocation;
  // 承認したときの端が変わった、基本設計の番号の行
  const bd = found.find((r) => r.ruleId === 'spec-drift' && r.message.text.includes('BD-0001'));
  assert.ok(bd, 'B-01 の行のずれ');
  assert.equal(at(bd).artifactLocation.uri, 'docs/基本設計/a.md');
  assert.ok(at(bd).region.snippet.text.includes('期限を決める'), '指摘の引用は、今の文');
  // 中身が変わった関数
  const fn = found.find((r) => r.ruleId === 'spec-drift' && r.message.text.includes('lookup'));
  assert.ok(fn, '関数のずれ');
  assert.equal(at(fn).artifactLocation.uri, 'src/a.ts');
  assert.ok(at(fn).region.startLine >= 1);
  // 番号のない箇条書き: 「同じ仕様か」の問い合わせが、今の文書のファイルと行と引用を持つ指摘になる
  const ask = found.find((r) => r.ruleId === 'spec-pending');
  assert.ok(ask, '同じ仕様かの問い合わせ');
  assert.equal(at(ask).artifactLocation.uri, 'docs/基本設計/a.md');
  assert.ok(at(ask).region.snippet.text.includes('記録する'), '今の文を引用する');
  assert.ok(ask.message.text.includes('BD-0002'));
  // 問い合わせは spec.db の pending に書かれるが、承認と番号は変わらない
  const d2 = openLedger(specDb);
  assert.equal(d2.prepare("SELECT COUNT(*) AS n FROM pending WHERE kind = '同じ仕様か'").get().n, 1);
  assert.equal(d2.prepare("SELECT COUNT(*) AS n FROM approval").get().n, 3, '承認の記録は増えない');
  // 番号の一覧をそのまま比べられるように、番号の順に並べる
  assert.deepEqual(d2.prepare('SELECT spec_no FROM basic_design ORDER BY spec_no').all().map((x) => x.spec_no), ['BD-0001', 'BD-0002'], '番号は変わらない');
  d2.close();

  // 列 state が「端の仕様を削除」のつながりは、ずれに数えない(有効なつながりだけを使う)。関数のずれと、問い合わせ 1 件が残る
  const d3 = openLedger(specDb);
  d3.prepare("UPDATE req_basic_link SET state = '端の仕様を削除' WHERE req = 'REQ-0001'").run();
  d3.close();
  const gone = reconcile(root, spec);
  assert.equal(gone['write-results.mjs --verify'].status, 0, gone['write-results.mjs --verify'].stderr);
  assert.equal(result(gone).ずれの件数, 2);
  assert.equal(sarifOf(spec).filter((r) => r.ruleId === 'spec-drift').length, 1);
  console.log('changed-content-drift.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
