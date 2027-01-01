#!/usr/bin/env node
// 目的: ledger-db.mjs が、spec.db を作り、版の違う DB で止まり、仕様の番号を振り直さずに増やし、文書の読み方の設定を読み、node:sqlite を使えない版で止まる理由を持つことを確かめる
// 引数: なし
// 読むもの: ../ledger-db.mjs、../../references/文書の読み方の設定.schema.json(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_READING, LedgerError, SPEC_NO_PATTERN, addRun, createLedger, currentRunId, featureId, fingerprint, formatNo, getSpec, insertSpec, layerOfNo, nextSpecNo, openLedger, overlapRatio, readReadingConfig, setSpecStatus, updateSpec } from '../../../共通/scripts/台帳の部品.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = tmpDir('ledger-db-');
try {
  // spec.db を作ると、版 2 と、番号の数え始めを持つ
  const file = path.join(tmp, '仕様管理', 'spec.db');
  const db = createLedger(file);
  assert.equal(db.prepare("SELECT value FROM db_meta WHERE key = 'schema_version'").get().value, '2');
  // 落ちたときの表の一覧を読みやすくするため、名前の順に並べる
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
  for (const t of ['approval', 'basic_design', 'code_symbol', 'db_meta', 'detail_code_link', 'detailed_design', 'entry_version', 'feature', 'no_downstream', 'no_upstream', 'pending', 'req_basic_link', 'basic_detail_link', 'requirement', 'run', 'source_file', 'test_case', 'test_link']) assert.ok(tables.includes(t), `表 ${t} がある`);

  // 番号は、工程ごとの形で増え、消した仕様の番号も使い回さない
  assert.equal(nextSpecNo(db, '要件'), 'REQ-0001');
  assert.equal(nextSpecNo(db, '要件'), 'REQ-0002');
  assert.equal(nextSpecNo(db, '基本設計'), 'BD-0001');
  assert.equal(nextSpecNo(db, '詳細設計'), 'DD-00001');
  assert.equal(formatNo('詳細設計', 12345), 'DD-12345');
  const run = addRun(db, '{}');
  assert.equal(currentRunId(db), run);
  const e = { doc_no: 'R-01', feature: featureId(db, '貸出'), doc: 'docs/a.md', line: 3, heading: '見出し', text: '文', fp: fingerprint('文') };
  insertSpec(db, '要件', 'REQ-0001', e, run);
  setSpecStatus(db, '要件', 'REQ-0001', '削除');
  assert.equal(getSpec(db, '要件', 'REQ-0001').status, '削除');
  assert.equal(nextSpecNo(db, '要件'), 'REQ-0003', '消えた仕様の番号 REQ-0001 は使い回さない');
  updateSpec(db, '要件', 'REQ-0001', { ...e, text: '直した文', fp: fingerprint('直した文') });
  assert.equal(getSpec(db, '要件', 'REQ-0001').status, '有効', '更新で有効に戻る');
  assert.equal(featureId(db, '貸出'), featureId(db, '貸出'));
  assert.equal(layerOfNo('BD-0001'), '基本設計');
  assert.equal(layerOfNo('R-01'), null);
  assert.ok(SPEC_NO_PATTERN.test('DD-00001') && !SPEC_NO_PATTERN.test('DD-1'));
  db.close();

  // 開き直せる。版が違う DB と、sqlite でないファイルと、ないファイルでは、止まる理由を持つ誤りを投げる
  openLedger(file).close();
  const old = path.join(tmp, 'old.db');
  const odb = createLedger(old);
  odb.prepare("UPDATE db_meta SET value = '9' WHERE key = 'schema_version'").run();
  odb.close();
  assert.throws(() => openLedger(old), (x) => x instanceof LedgerError && x.code === 1 && x.reason.includes('版') && x.next.length > 0);
  const text = put(tmp, '偽.db', 'これは sqlite ではない');
  assert.throws(() => openLedger(text), (x) => x instanceof LedgerError && x.code === 1);
  assert.throws(() => openLedger(path.join(tmp, 'ない.db')), (x) => x instanceof LedgerError && x.code === 1);

  // 指紋は空白の数に左右されず 16 字で、重なりは同じ文で 1、全く違う文で 0 に近い
  assert.equal(fingerprint('a  b\n c'), fingerprint('a b c'));
  // 指紋は、16 進数の 16 字
  assert.match(fingerprint('x'), /^[0-9a-f]{16}$/);
  assert.equal(overlapRatio('貸出期間は 14 日とする', '貸出期間は 14 日とする'), 1);
  assert.ok(overlapRatio('貸出期間は 14 日とする', '貸出期間は 21 日とする') >= 0.5);
  assert.ok(overlapRatio('貸出期間は 14 日とする', '返却箱を使う') < 0.5);

  // 文書の読み方の設定: ないときは既定の値、あるときは欄ごとに置き換える。欄の名前と値が違うときは、止まる理由を投げる
  assert.deepEqual(readReadingConfig(null), DEFAULT_READING);
  const cfg = put(tmp, 'cfg.json', JSON.stringify({ 版: '1', 見出しの深さ: 2, テストのフォルダ: { 単体: 'tests/u' } }));
  const r = readReadingConfig(cfg);
  assert.equal(r.見出しの深さ, 2);
  assert.equal(r.テストのフォルダ.単体, 'tests/u');
  assert.equal(r.テストのフォルダ.結合, 'integration');
  const bad = (obj) => assert.throws(() => readReadingConfig(put(tmp, 'bad.json', typeof obj === 'string' ? obj : JSON.stringify(obj))), (x) => x instanceof LedgerError && x.code === 1 && x.next.length > 0);
  bad({ 見出しの深さ: 0 });
  bad({ 未知の欄: 1 });
  bad({ 文書のフォルダ: { 要件: '/abs' } });
  bad({ 文書のフォルダ: { 設計: 'x' } });
  bad({ 文書の番号の形: '(' });
  bad('{ これは JSON ではない');
  // 形のファイルを持つスキル(reconciling-specification-layers)では、形のファイルの欄が、読む欄と同じ
  const schemaFile = path.join(HERE, '..', '..', 'references', '文書の読み方の設定.schema.json');
  // 欄の並びによらずに比べるため、名前の順にそろえる
  if (fs.existsSync(schemaFile)) assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(schemaFile, 'utf8')).properties).sort(), ['テストのフォルダ', '文書のフォルダ', '文書の番号の形', '版', '見出しの深さ']);

  // node:sqlite を使えない版のふり(環境変数)では、sqliteAvailable が false で、ファイルを作ろうとすると終了コード 5 の理由を持つ誤りになる
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { sqliteAvailable, createLedger } from ${JSON.stringify(path.join(HERE, '..', '../../共通/scripts/台帳の部品.mjs'))};
    let code = null;
    try { createLedger(${JSON.stringify(path.join(tmp, 'x.db'))}); } catch (e) { code = [e.code, e.reason]; }
    console.log(JSON.stringify([sqliteAvailable, code]));
  `], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NO_SQLITE: '1' } });
  assert.equal(child.status, 0, child.stderr);
  const [avail, err] = JSON.parse(child.stdout);
  assert.equal(avail, false);
  assert.equal(err[0], 5);
  assert.ok(err[1].includes('node を 22.5 以上にする'));
  // 使える版では、実験の機能の警告が標準エラーに出ない
  const ok = spawnSync(process.execPath, ['--input-type=module', '-e', `import { sqliteAvailable } from ${JSON.stringify(path.join(HERE, '..', '../../共通/scripts/台帳の部品.mjs'))}; console.log(sqliteAvailable);`], { encoding: 'utf8' });
  assert.equal(ok.stdout.trim(), 'true');
  // node:sqlite の実験中の機能の警告が、標準エラーに混ざらないことを確かめる
  assert.ok(!/SQLite is an experimental/.test(ok.stderr), ok.stderr);
  // 前の版(版 1)の spec.db は、列 state がないので、版を言う理由を持つ誤りで止まる(列を足して読み進めず、spec.db を変えない)
  const v1 = path.join(tmp, '版1', 'spec.db');
  const v1db = createLedger(v1);
  v1db.prepare("UPDATE db_meta SET value = '1' WHERE key = 'schema_version'").run();
  v1db.close();
  const v1Before = fs.readFileSync(v1);
  assert.throws(() => openLedger(v1), (x) => x instanceof LedgerError && x.code === 1 && x.reason.includes('schema_version 1') && x.reason.includes('スキルの版(2)') && x.next.length > 0);
  assert.ok(fs.readFileSync(v1).equals(v1Before), '止まったあとも、前の版の spec.db は 1 バイトも変わらない');
  // 4 つのつながりの表は、列 state(既定「有効」)を持つ
  const sdb = createLedger(path.join(tmp, 'state', 'spec.db'));
  for (const t of ['req_basic_link', 'basic_detail_link', 'detail_code_link', 'test_link']) {
    const col = sdb.prepare(`PRAGMA table_info(${t})`).all().find((c) => c.name === 'state');
    assert.ok(col, `${t} が列 state を持つ`);
    assert.equal(col.dflt_value, "'有効'");
    assert.equal(col.notnull, 1);
  }
  // 仕様を「削除」にすると、同じ処理の中で、その仕様を端に持つつながりの state が「端の仕様を削除」になり、行は残る。ほかのつながりは変わらない
  const run2 = addRun(sdb, '{}');
  const mk = (layer, no) => { const e = { doc: 'd.md', line: 1, heading: 'h', text: no, fp: fingerprint(no) }; insertSpec(sdb, layer, no, e, run2); };
  mk('要件', 'REQ-0001'); mk('基本設計', 'BD-0001'); mk('基本設計', 'BD-0002'); mk('詳細設計', 'DD-00001');
  sdb.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES('REQ-0001', 'BD-0001', 'a', 'b', '承認', 1), ('REQ-0001', 'BD-0002', 'a', 'c', '番号', NULL)").run();
  sdb.prepare("INSERT INTO basic_detail_link(bd, dd, bd_fp, dd_fp, origin, approval_id) VALUES('BD-0001', 'DD-00001', 'b', 'd', '承認', 2)").run();
  sdb.prepare("INSERT INTO detail_code_link(dd, sym_key, dd_fp, sym_fp, origin, approval_id) VALUES('DD-00001', 'f', 'd', 'e', '番号', NULL)").run();
  sdb.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES('DD-00001', '単体', 'u', 'd', 'x', '承認', 3)").run();
  setSpecStatus(sdb, '基本設計', 'BD-0001', '削除');
  // 期待の一覧と 1 件ずつ比べるため、行を入れた順に並べる
  const states = (t) => sdb.prepare(`SELECT state FROM ${t} ORDER BY rowid`).all().map((r) => r.state);
  assert.deepEqual(states('req_basic_link'), ['端の仕様を削除', '有効']);
  assert.deepEqual(states('basic_detail_link'), ['端の仕様を削除']);
  assert.deepEqual(states('detail_code_link'), ['有効']);
  setSpecStatus(sdb, '詳細設計', 'DD-00001', '削除');
  assert.deepEqual(states('detail_code_link'), ['端の仕様を削除']);
  assert.deepEqual(states('test_link'), ['端の仕様を削除']);
  assert.equal(Number(sdb.prepare('SELECT COUNT(*) AS n FROM req_basic_link').get().n), 2, '行は消さない');
  // 先に入れた行(端の仕様を削除した行)を見るため、行を入れた順に並べて最初の 1 件を取る
  assert.equal(sdb.prepare('SELECT approval_id FROM req_basic_link ORDER BY rowid').get().approval_id, 1, '承認の履歴(approval_id)を残す');
  sdb.close();
  console.log('ledger-db.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
