#!/usr/bin/env node
// 目的: dump-ledger-sql.mjs が、sqlite3 の .dump と同じ形(表の定義、rowid の順の行、索引、制御文字を持つ文の unistr)の文字を作り、同じ DB なら同じ文字になり、知らない表を持つ DB では止まることを確かめる
// 引数: なし
// 読むもの: ../dump-ledger-sql.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, createLedger, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { dumpLedgerSql, quoteValue } from '../../../共通/scripts/台帳の部品.mjs';
import { buildMarksScenario, tmpDir } from './ledger-fixture.mjs';

const tmp = tmpDir('dump-ledger-sql-');
try {
  // 値の書き方(sqlite3 3.54 の .dump の出力と同じ)
  assert.equal(quoteValue(null), 'NULL');
  assert.equal(quoteValue(5), '5');
  assert.equal(quoteValue("it's"), "'it''s'");
  assert.equal(quoteValue('日本語'), "'日本語'");
  assert.equal(quoteValue('a\nb'), "unistr('a\\u000ab')");
  assert.equal(quoteValue('x\ry\'z'), "unistr('x\\u000dy''z')");
  assert.equal(quoteValue('t\tx'), "unistr('t\\u0009x')");
  assert.equal(quoteValue('a\\\nb'), "unistr('a\\\\\\u000ab')");
  assert.equal(quoteValue('a\\b'), "'a\\b'");
  assert.equal(quoteValue(''), "''");

  // 全体の形
  const file = path.join(tmp, 'a.db');
  const db = createLedger(file);
  db.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES('つながり', '鈴木', '2026-12-01', ?, 'h', NULL)").run("承認\n'する'");
  db.prepare("INSERT INTO feature(name) VALUES('貸出')").run();
  const text = dumpLedgerSql(db);
  const lines = text.split('\n');
  assert.equal(lines[0], 'PRAGMA foreign_keys=OFF;');
  assert.equal(lines[1], 'BEGIN TRANSACTION;');
  assert.equal(lines.at(-2), 'COMMIT;');
  assert.equal(lines.at(-1), '');
  assert.ok(lines.includes("INSERT INTO db_meta VALUES('schema_version','2');"));
  assert.ok(lines.includes("INSERT INTO approval VALUES(1,'つながり','鈴木','2026-12-01',unistr('承認\\u000a''する'''),'h',NULL);"));
  assert.ok(lines.includes("INSERT INTO feature VALUES(1,'貸出');"));
  // 表の定義は、索引より前にある
  const lastTable = Math.max(...lines.map((l, i) => (l.startsWith('CREATE TABLE ') ? i : -1)));
  const firstIndex = lines.findIndex((l) => l.startsWith('CREATE INDEX '));
  assert.ok(lastTable < firstIndex);
  assert.ok(lines.includes('CREATE TABLE db_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);'));
  // 受入条件 13: 同じ DB なら同じ文字。ファイルを写して開き直しても同じ
  assert.equal(dumpLedgerSql(db), text);
  db.close();
  const copy = path.join(tmp, 'b.db');
  fs.copyFileSync(file, copy);
  const dbc = openLedger(copy);
  assert.equal(dumpLedgerSql(dbc), text);
  dbc.close();

  // 全部の場合を持つ DB でも、行が rowid の順で、同じ DB を 2 回書き出すと同じ
  const { db: big } = buildMarksScenario(path.join(tmp, 'c.db'));
  const t1 = dumpLedgerSql(big);
  assert.equal(dumpLedgerSql(big), t1);
  assert.ok(t1.split('\n').filter((l) => l.startsWith('INSERT INTO requirement ')).length === 12);
  // 行を入れた順が番号の順と違うときも、入れた順に並ぶことを確かめるため、一番小さい番号の要件を最後に入れる
  big.prepare("INSERT INTO requirement(spec_no, status, created_run, text, fp) VALUES('REQ-0000', '有効', 1, '最後に入れた要件', 'f')").run();
  // INSERT の文から、最初の列の番号だけを取り出す
  const reqNos = dumpLedgerSql(big).split('\n').filter((l) => l.startsWith('INSERT INTO requirement ')).map((l) => /VALUES\('(REQ-[0-9]+)'/.exec(l)[1]);
  assert.deepEqual(reqNos, [...Array.from({ length: 12 }, (_, i) => `REQ-${String(i + 1).padStart(4, '0')}`), 'REQ-0000'], '行は、入れた順(rowid)に並ぶ');
  // 検査の指摘の記録の表(finding_record)がある DB も、止まらずに書き出す
  big.exec('CREATE TABLE finding_record(a)');
  big.prepare('INSERT INTO finding_record VALUES(?)').run('指摘');
  assert.ok(dumpLedgerSql(big).includes("INSERT INTO finding_record VALUES('指摘');"));
  // 知らない表があるときは、書き出さずに止まる
  big.exec('CREATE TABLE extra(a)');
  assert.throws(() => dumpLedgerSql(big), (e) => e instanceof LedgerError && e.reason.includes('extra') && e.next.length > 0);
  big.close();
  console.log('dump-ledger-sql.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
