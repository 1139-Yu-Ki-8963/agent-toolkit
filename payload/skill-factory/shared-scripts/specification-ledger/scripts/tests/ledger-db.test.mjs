#!/usr/bin/env node
// 目的: ledger-db.mjs が、spec.db を作り、版の違う DB で止まり、仕様の番号を振り直さずに増やし、文書の読み方の設定を読み、node:sqlite を使えない版で止まる理由を持つことを確かめる
// 引数: なし
// 読むもの: ../ledger-db.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_READING, LedgerError, SPEC_NO_PATTERN, addRun, createLedger, currentRunId, featureId, fingerprint, formatNo, getSpec, insertSpec, layerOfNo, nextSpecNo, openLedger, overlapRatio, readReadingConfig, setSpecStatus, updateSpec } from '../ledger-db.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = tmpDir('ledger-db-');
try {
  // spec.db を作ると、版 1 と、番号の数え始めを持つ
  const file = path.join(tmp, '仕様管理', 'spec.db');
  const db = createLedger(file);
  assert.equal(db.prepare("SELECT value FROM db_meta WHERE key = 'schema_version'").get().value, '1');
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
  if (fs.existsSync(schemaFile)) assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(schemaFile, 'utf8')).properties).sort(), ['テストのフォルダ', '文書のフォルダ', '文書の番号の形', '版', '見出しの深さ']);

  // node:sqlite を使えない版のふり(環境変数)では、sqliteAvailable が false で、ファイルを作ろうとすると終了コード 2 の理由を持つ誤りになる
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { sqliteAvailable, createLedger } from ${JSON.stringify(path.join(HERE, '..', 'ledger-db.mjs'))};
    let code = null;
    try { createLedger(${JSON.stringify(path.join(tmp, 'x.db'))}); } catch (e) { code = [e.code, e.reason]; }
    console.log(JSON.stringify([sqliteAvailable, code]));
  `], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NO_SQLITE: '1' } });
  assert.equal(child.status, 0, child.stderr);
  const [avail, err] = JSON.parse(child.stdout);
  assert.equal(avail, false);
  assert.equal(err[0], 2);
  assert.ok(err[1].includes('node を 22.5 以上にする'));
  // 使える版では、実験の機能の警告が標準エラーに出ない
  const ok = spawnSync(process.execPath, ['--input-type=module', '-e', `import { sqliteAvailable } from ${JSON.stringify(path.join(HERE, '..', 'ledger-db.mjs'))}; console.log(sqliteAvailable);`], { encoding: 'utf8' });
  assert.equal(ok.stdout.trim(), 'true');
  assert.ok(!/SQLite is an experimental/.test(ok.stderr), ok.stderr);
  console.log('ledger-db.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
