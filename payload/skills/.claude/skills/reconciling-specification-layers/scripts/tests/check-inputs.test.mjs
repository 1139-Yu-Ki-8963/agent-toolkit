#!/usr/bin/env node
// 目的: check-inputs.mjs が、確定した入力から文書の読み方を(前の回、既定の値の順に)決め、node:sqlite を使えない版で終了コード 5、フォルダを読めないとき、spec.db を読めないとき、spec.db の版が違うとき、前の回の読み方が JSON として読めないか形に合わないとき、spec.db に書き出しを決めていない表があるときに終了コード 1 で理由と次にすることを出すことと、回の検査の記録を、形のファイルで確かめて読み書きし、前の版の欄の名前を今の名前に直して読むことを確かめる
// 引数: なし
// 読むもの: ../check-inputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createLedger, addRun, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { currentFinding, readRunRecord, requireUnchanged, writeRunRecord } from '../仕様台帳の検査.mjs';
import { fileQuote } from '../../../共通/scripts/fingerprint.mjs';
import { SCRIPTS, buildBaseline, inputArgs, runScript } from './pipeline-helper.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('check-inputs', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-inputs-');
try {
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  buildBaseline(root, spec);
  const ok = runScript('check-inputs.mjs', [spec, ...inputArgs(root)]);
  assert.equal(ok.status, 0, ok.stderr);
  const r = JSON.parse(ok.stdout).確定した入力;
  assert.equal(r['spec.db のパス'], path.join(spec, 'spec.db'));
  assert.equal(r.仕様管理のフォルダ, spec);
  assert.equal(r.設計の文書のフォルダのパス, path.join(root, 'docs'));
  assert.equal(r.コードのフォルダのパス, path.join(root, 'src'));
  assert.equal(r.テストのフォルダのパス, path.join(root, 'tests'));
  // 前の回の reading_config から読む(設定のファイルがないとき)
  assert.equal(r.設定の出どころ, '前の回');
  assert.deepEqual(r.設定.テストのフォルダ, { 単体: 'unit', 結合: 'integration', 総合: 'e2e' });
  assert.equal(r.設定.見出しの深さ, 1);
  // 前の回の run が読み方を持たないときは、既定の値
  const bare = path.join(tmp, 'bare');
  fs.mkdirSync(bare);
  const bdb = createLedger(path.join(bare, 'spec.db'));
  addRun(bdb, '{}');
  bdb.close();
  const dflt = JSON.parse(runScript('check-inputs.mjs', [bare, ...inputArgs(root)]).stdout).確定した入力;
  assert.equal(dflt.設定の出どころ, '既定の値');
  assert.equal(dflt.設定.文書の番号の形, '[A-Z]{1,4}-[0-9]{1,5}');
  // 前の回の run が持つ読み方の欄は、欄ごとに既定の値を置き換えて使い、仕様管理のフォルダの設定のファイルは読まない
  const prevDir = path.join(tmp, 'prev');
  fs.mkdirSync(prevDir);
  const pdb = createLedger(path.join(prevDir, 'spec.db'));
  addRun(pdb, JSON.stringify({ 版: '1', 見出しの深さ: 2, テストのフォルダ: { 単体: 'u' } }));
  pdb.close();
  put(prevDir, '文書の読み方の設定.json', JSON.stringify({ 見出しの深さ: 3 }));
  const fromPrev = JSON.parse(runScript('check-inputs.mjs', [prevDir, ...inputArgs(root)]).stdout).確定した入力;
  assert.equal(fromPrev.設定の出どころ, '前の回');
  assert.equal(fromPrev.設定.見出しの深さ, 2);
  assert.equal(fromPrev.設定.テストのフォルダ.単体, 'u');
  assert.equal(fromPrev.設定.テストのフォルダ.結合, 'integration');
  // 前の回の読み方が JSON でない、形に合わない、フォルダの外を指すときは、古い回と既定の値に進まずに、終了コード 1 で止まる
  for (const [name, json, what] of [['broken', '{', 'JSON として読めない'], ['list', '[]', '全体が組でない'], ['depth', JSON.stringify({ 版: '1', 見出しの深さ: 9 }), '見出しの深さ'], ['outside', JSON.stringify({ 版: '1', 文書のフォルダ: { 要件: '../x' } }), '空でない相対のフォルダの名前でない']]) {
    const dir = path.join(tmp, `reading-${name}`);
    fs.mkdirSync(dir);
    const xdb = createLedger(path.join(dir, 'spec.db'));
    addRun(xdb, JSON.stringify({ 版: '1', 見出しの深さ: 2 }));
    addRun(xdb, json);
    xdb.close();
    const before = fs.readFileSync(path.join(dir, 'spec.db'));
    for (const script of ['check-inputs.mjs', 'read-current-entries.mjs']) {
      const x = runScript(script, [dir, ...inputArgs(root), ...(script === 'check-inputs.mjs' ? [] : ['--overwrite'])]);
      assert.equal(x.status, 1, `${name} ${script} ${x.stderr}`);
      assert.ok(x.stderr.includes('理由: spec.db の回 2 の文書の読み方が形に合わない(') && x.stderr.includes(what), x.stderr);
      assert.ok(x.stderr.includes('ユーザーが次にすること: spec.db を'), x.stderr);
      assert.ok(!x.stderr.includes('reading.json'), '一時のファイルのパスを出さない');
    }
    assert.ok(before.equals(fs.readFileSync(path.join(dir, 'spec.db'))), 'spec.db を変えない');
  }
  // 異常 1: node:sqlite を使えない版(22.5 より前)は、理由「node を 22.5 以上にする」で終了コード 5
  const old = runScript('check-inputs.mjs', [spec, ...inputArgs(root)], { SPEC_LEDGER_NO_SQLITE: '1' });
  assert.equal(old.status, 5);
  assert.ok(old.stderr.includes('理由: node を 22.5 以上にする'), old.stderr);
  assert.ok(old.stderr.includes('ユーザーが次にすること: '), old.stderr);
  // 異常 4: 設計の文書、コード、テストのフォルダを読めない
  for (const [flag, name] of [['--docs', '設計の文書'], ['--code', 'コード'], ['--tests', 'テスト']]) {
    const args = inputArgs(root);
    args[args.indexOf(flag) + 1] = path.join(tmp, 'ない');
    const bad = runScript('check-inputs.mjs', [spec, ...args]);
    assert.equal(bad.status, 1, flag);
    // 文の途中に入る、流すたびに変わるパスを、どの文字でもよいことにして探す
    assert.match(bad.stderr, new RegExp(`理由: ${name}のフォルダ .*ない を読めない`));
    assert.ok(bad.stderr.includes('ユーザーが次にすること: '), bad.stderr);
  }
  // spec.db がない、sqlite のファイルでない
  const none = runScript('check-inputs.mjs', [path.join(tmp, '空'), ...inputArgs(root)]);
  assert.equal(none.status, 1);
  // 文の途中に入る、流すたびに変わるパスを、どの文字でもよいことにして探す
  assert.match(none.stderr, /理由: .*spec\.db を読めない/);
  assert.ok(none.stderr.includes('generating-specification-ledger で spec.db を作ってから'), none.stderr);
  const junk = path.join(tmp, 'junk');
  put(junk, 'spec.db', 'sqlite ではない');
  const junkRun = runScript('check-inputs.mjs', [junk, ...inputArgs(root)]);
  assert.equal(junkRun.status, 1);
  // 文の途中に入る、流すたびに変わるパスを、どの文字でもよいことにして探す
  assert.match(junkRun.stderr, /理由: .*spec\.db を読めない/);
  // 異常 5: spec.db の版がスキルの版と違う。理由は版の違いを言う
  const odb = createLedger(path.join(tmp, 'old', 'spec.db'));
  odb.prepare("UPDATE db_meta SET value = '9' WHERE key = 'schema_version'").run();
  odb.close();
  const oldVer = runScript('check-inputs.mjs', [path.join(tmp, 'old'), ...inputArgs(root)]);
  assert.equal(oldVer.status, 1);
  assert.ok(oldVer.stderr.includes('理由: spec.db の版 9 がスキルの版 2 と違う'), oldVer.stderr);
  assert.ok(oldVer.stderr.includes('ユーザーが次にすること: '), oldVer.stderr);
  // どれかの回の検査の記録が形に合わないときは、spec.db に今の回を足す前に、回の番号を言う理由で止まる
  const recDir = path.join(tmp, 'badrecord');
  buildBaseline(root, recDir);
  const recDb = openLedger(path.join(recDir, 'spec.db'));
  const reading = JSON.parse(recDb.prepare('SELECT reading_config AS j FROM run').get().j);
  addRun(recDb, JSON.stringify({ ...reading, 指摘の記録: [] }));
  addRun(recDb, JSON.stringify(reading));
  recDb.close();
  const badRecord = runScript('check-inputs.mjs', [recDir, ...inputArgs(root)]);
  assert.equal(badRecord.status, 1);
  assert.ok(badRecord.stderr.includes('理由: spec.db の回 2 の検査の記録が形に合わない(/読んだ件数: 必須の欄がない'), badRecord.stderr);
  // 指摘の記録の表の行が形に合わないときも、spec.db に今の回を足す前に止まる
  const rowDir = path.join(tmp, 'badrow');
  buildBaseline(root, rowDir);
  const rowDb = openLedger(path.join(rowDir, 'spec.db'));
  const zero = { 要件: 1, 基本設計: 0, 詳細設計: 0, コード: 0, 単体テスト: 0, 結合テスト: 0, 総合テスト: 0, 読めなかった資料: 0 };
  writeRunRecord(rowDb, 1, { 読んだ件数: zero }, [{ 番号: 'F001', 'fileQuoteTarget/v1': 'a'.repeat(16), 'fileQuote/v1': fileQuote('docs/a.md', 'りんご'), target: 'REQ-0001:基本設計', rule: 'spec-gap', file: 'docs/a.md', line: 1, quote: 'りんご', message: 'm' }]);
  rowDb.exec("UPDATE finding_record SET no = 'F001x'");
  rowDb.close();
  const badRow = runScript('check-inputs.mjs', [rowDir, ...inputArgs(root)]);
  assert.equal(badRow.status, 1);
  assert.ok(badRow.stderr.includes('理由: spec.db の回 1 の検査の記録が形に合わない(/指摘の記録/0/番号: '), badRow.stderr);
  // リンクを通ったパスで直接実行しても、何もせずに終わらず、引数を確かめる
  const link = path.join(tmp, 'リンク');
  fs.symlinkSync(SCRIPTS, link);
  for (const n of ['check-inputs', 'read-current-entries', 'check-layers', 'write-results']) assert.equal(spawnSync(process.execPath, [path.join(link, '仕様台帳の検査.mjs'), n], { encoding: 'utf8' }).status, 2, n);
  assert.equal(spawnSync(process.execPath, [path.join(link, 'make-sample.mjs')], { encoding: 'utf8' }).status, 2, 'make-sample.mjs');
  // 回の検査の記録: 検査の欄を持たない回は空の組、形に合う記録は読み書きでき、形に合わない記録は書く前に戻して止まる
  const count = { 要件: 1, 基本設計: 1, 詳細設計: 0, コード: 0, 単体テスト: 0, 結合テスト: 0, 総合テスト: 0, 読めなかった資料: 0 };
  const rdb = createLedger(path.join(tmp, 'record', 'spec.db'));
  const runId = addRun(rdb, JSON.stringify({ 版: '1' }));
  assert.deepEqual(readRunRecord(rdb, runId), {});
  writeRunRecord(rdb, runId, { 読んだ件数: count });
  // 書いた中身の指紋は spec.db の全部の表から決まり、値を先に書けないので、形だけを確かめて、残りの欄を比べる
  const { 書いた中身の指紋: seal, ...recorded } = readRunRecord(rdb, runId);
  assert.match(seal, /^[0-9a-f]{64}$/, '書いた中身の指紋が、64 桁の 16 進数である');
  assert.deepEqual(recorded, { 読んだ件数: count });
  requireUnchanged(rdb, runId, 'spec.db');
  const rawOf = () => rdb.prepare('SELECT reading_config AS j FROM run WHERE run_id = ?').get(runId).j;
  assert.equal(JSON.parse(rawOf()).版, '1', '読み方の欄は残る');
  const kept = rawOf();
  assert.throws(() => writeRunRecord(rdb, runId, { 検査の結果: { 要確認: 1 } }), (e) => e.code === 1 && e.reason.includes(`spec.db の回 ${runId} の検査の記録が形に合わない(`));
  assert.equal(rawOf(), kept, '形に合わない記録は残らない');
  for (const [json, what] of [['{', 'JSON として読めない'], ['[]', '全体が組でない'], [JSON.stringify({ 読んだ件数: { 要件: 'x' } }), '読んだ件数']]) {
    rdb.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(json, runId);
    assert.throws(() => readRunRecord(rdb, runId), (e) => e.code === 1 && e.reason.includes(what), what);
  }
  // 前の版の記録(欄 fp、fpTarget、指紋と、16 桁の指紋)は、今の欄の名前と今の作り方の指紋に直して読む。引用は、コードのずれだけ、先頭の工程の名前を外す
  const legacy = { 番号: 'F001', fpTarget: 'a'.repeat(16), fp: 'b'.repeat(16), rule: 'spec-gap', file: 'docs/a.md', line: 1, quote: 'りんご', message: 'm' };
  const now = { 番号: 'F001', 'fileQuoteTarget/v1': 'a'.repeat(16), 'fileQuote/v1': fileQuote('docs/a.md', 'りんご'), target: 'REQ-0001:基本設計', rule: 'spec-gap', file: 'docs/a.md', line: 1, quote: 'りんご', message: 'm' };
  assert.deepEqual(currentFinding(legacy), { ...now, target: null }, '前の版の記録は、指す欄を持たないので null にする');
  assert.deepEqual(currentFinding(now), now);
  assert.deepEqual(currentFinding({ ...legacy, fp: now['fileQuote/v1'] }), { ...now, target: null }, '今の作り方の指紋は、そのまま使い、指す欄は null にする');
  const code = currentFinding({ ...legacy, rule: 'spec-drift', file: 'src/a.ts', quote: '関数 lookup' });
  assert.equal(code.quote, 'lookup');
  assert.equal(code['fileQuote/v1'], fileQuote('src/a.ts', 'lookup'));
  rdb.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(JSON.stringify({ 読んだ件数: count, 検査の結果: { 要確認: 1, 仕様: 1, 抜け: 1, ずれ: 0, 指紋: [legacy.fpTarget] }, 指摘の記録: [legacy] }), runId);
  assert.deepEqual(readRunRecord(rdb, runId), { 読んだ件数: count, 検査の結果: { 要確認: 1, 仕様: 1, 抜け: 1, ずれ: 0, 'fileQuoteTarget/v1': [legacy.fpTarget] }, 指摘の記録: [{ ...now, target: null }] });
  // 指摘の記録の表: 書いた回は表から読み、同じ回を書き直すと行が入れ替わる
  const found = (id) => readRunRecord(rdb, id).指摘の記録;
  const run2 = addRun(rdb, JSON.stringify({ 版: '1' }));
  const twelve = { ...now, 番号: 'F1012', file: null, line: null, quote: null };
  writeRunRecord(rdb, run2, { 読んだ件数: count }, [now, twelve]);
  writeRunRecord(rdb, run2, { 読んだ件数: count }, [twelve, now]);
  assert.deepEqual(found(run2), [twelve, now]);
  // 前の版が run の JSON に記録を書いた回を、指摘 0 件で書き直すと、古い記録は読まれない
  assert.equal(found(runId).length, 1);
  writeRunRecord(rdb, runId, {}, []);
  assert.equal(found(runId), undefined);
  // 形に合わない記録は、書いた直後の確かめで外れになり、run の行も表の行も書く前に戻る
  const before2 = rdb.prepare('SELECT reading_config AS j FROM run WHERE run_id = ?').get(run2).j;
  for (const bad of [{ 番号: 'F1' }, { 番号: 'F001x' }, { 'fileQuoteTarget/v1': 'Z'.repeat(16) }, { 'fileQuote/v1': 'fileQuote/v1:' }, { target: '' }, { rule: 'x' }, { file: '' }, { line: 0 }, { line: 'abc' }, { quote: '' }, { message: '' }]) {
    assert.throws(() => writeRunRecord(rdb, run2, { 読んだ件数: { ...count, 要件: 9 } }, [{ ...now, ...bad }]), (e) => e.code === 1 && e.reason.includes(`spec.db の回 ${run2} の検査の記録が形に合わない(/指摘の記録/0/`), JSON.stringify(bad));
    assert.deepEqual(found(run2), [twelve, now]);
    assert.equal(rdb.prepare('SELECT reading_config AS j FROM run WHERE run_id = ?').get(run2).j, before2);
  }
  rdb.close();
  // 書き出しを決めていない表を持つ spec.db では、今の回を足す前に、表の名前を出して止まる
  const extra = path.join(tmp, 'extra');
  buildBaseline(root, extra);
  const xdb = openLedger(path.join(extra, 'spec.db'));
  xdb.exec('CREATE TABLE extra(a TEXT)');
  xdb.close();
  const unknown = runScript('check-inputs.mjs', [extra, ...inputArgs(root)]);
  assert.equal(unknown.status, 1, unknown.stderr);
  assert.ok(unknown.stderr.includes('理由: spec.db に、書き出しを決めていない表 extra がある'), unknown.stderr);
  // 引数の誤り
  assert.equal(runScript('check-inputs.mjs', []).status, 2);
  assert.equal(runScript('check-inputs.mjs', [spec, '--docs', 'a']).status, 2);
  assert.equal(runScript('check-inputs.mjs', [...inputArgs(root)]).status, 2);
  console.log('check-inputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
