#!/usr/bin/env node
// 目的: write-results.mjs が、spec.sql(spec.db の .dump と同じ文字)、仕様管理票.html、検査の指摘.sarif.json を直接書き、SARIF の results の件数が抜けの件数とずれの件数の合計と一致し(抜けとずれが 0 件のときもファイルを書く)、指摘ごとの通し番号 F001 から(properties の欄「番号」)と、前の回との状態 baselineState(new、unchanged、updated、absent)を持ち、承認のあとに変わった欄のモーダルが承認したときの中身と今の中身を持ち、中身が違うファイルがあって --overwrite がないときは書かずに終了コード 4、3 つとも中身が同じなら書かずに終了コード 3、同じ spec.db なら同じ中身になることを確かめる
// 引数: なし
// 読むもの: ../write-results.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dumpLedgerSql } from '../dump-ledger-sql.mjs';
import { fileQuote } from '../fingerprint.mjs';
import { openLedger } from '../ledger-db.mjs';
import { verifyLedgerHtml } from '../render-ledger-html.mjs';
import { buildSarif } from '../write-results.mjs';
import { approveLink, buildBaseline, inputArgs, runScript, writeCleanProject } from './pipeline-helper.mjs';
import { tmpDir, writeLoanSample } from './ledger-fixture.mjs';

const tmp = tmpDir('write-results-');
const edit = (root, rel, from, to) => {
  const f = path.join(root, rel);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes(from), `${rel} に ${from} がある`);
  fs.writeFileSync(f, t.replace(from, to));
};
const upto = (root, spec) => {
  for (const [name, args] of [['read-current-entries.mjs', [spec, ...inputArgs(root), '--overwrite']], ['check-layers.mjs', [spec]]]) {
    const r = runScript(name, args);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
  }
};
const names = ['spec.sql', '仕様管理票.html', '検査の指摘.sarif.json'];
const bytes = (spec) => names.map((n) => fs.readFileSync(path.join(spec, n)));
try {
  // 1. 抜けとずれが 0 件でも、3 つのファイルを書く。results は空
  const rootC = path.join(tmp, 'clean');
  writeCleanProject(rootC);
  const specC = path.join(tmp, 'specC');
  buildBaseline(rootC, specC);
  upto(rootC, specC);
  const wc = runScript('write-results.mjs', [specC]);
  assert.equal(wc.status, 0, wc.stderr);
  const sarifC = JSON.parse(fs.readFileSync(path.join(specC, '検査の指摘.sarif.json'), 'utf8'));
  assert.equal(sarifC.version, '2.1.0');
  assert.deepEqual(sarifC.runs[0].results, [], '指摘 0 件でも、ファイルはある');
  assert.equal(sarifC.runs[0].tool.driver.name, 'reconciling-specification-layers');
  const outC = JSON.parse(wc.stdout);
  assert.equal(outC.書いたファイルの一覧.length, 3);
  assert.deepEqual(outC.変更なしのパスの一覧, []);

  // 2. 抜けとずれの件数 = results の件数。承認のあとに変わった欄のモーダルは、承認したときの中身と今の中身を持つ
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  const dbFile = buildBaseline(root, spec);
  assert.equal(approveLink(dbFile, 'req_basic_link', 'REQ-0001', 'BD-0001'), 1);
  edit(root, 'docs/基本設計/貸出.md', '会員証と本のバーコードを読み取る', '会員証と本のバーコードを読み取って確かめる');
  upto(root, spec);
  const counts = JSON.parse(runScript('check-layers.mjs', [spec]).stdout).検査の結果;
  const w1 = runScript('write-results.mjs', [spec]);
  assert.equal(w1.status, 0, w1.stderr);
  const sql = fs.readFileSync(path.join(spec, 'spec.sql'), 'utf8');
  const html = fs.readFileSync(path.join(spec, '仕様管理票.html'), 'utf8');
  const sarif = JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8'));
  const results = sarif.runs[0].results;
  assert.ok(counts.抜けの件数 > 0 && counts.ずれの件数 === 1);
  assert.equal(results.length, counts.抜けの件数 + counts.ずれの件数, '受入条件 14: results の件数が、抜けとずれの件数の合計');
  assert.equal(new Set(results.map((r) => r.partialFingerprints['fileQuoteTarget/v1'])).size, results.length);
  for (const r of results) {
    assert.ok(['spec-gap', 'spec-orphan', 'spec-drift', 'spec-pending'].includes(r.ruleId));
    assert.equal(r.baselineState, 'new', '前の回に検査の結果がないので、すべて新しい');
    assert.match(r.partialFingerprints['fileQuote/v1'], /^fileQuote\/v1:[0-9a-f]{32}$/);
    // 前の版の 16 桁の指紋を持つ記録は、今の形に直して比べる
    const legacy = { fpTarget: 'a'.repeat(16), fp: 'b'.repeat(16), rule: 'spec-gap', file: 'docs/a.md', line: 1, quote: 'りんご', message: 'm' };
    const now = { ...legacy, fp: fileQuote('docs/a.md', 'りんご') };
    assert.equal(buildSarif([now], new Map([[legacy.fpTarget, legacy]])).runs[0].results[0].baselineState, 'unchanged');
    assert.equal(buildSarif([], new Map([[legacy.fpTarget, legacy]])).runs[0].results[0].partialFingerprints['fileQuote/v1'], now.fp);
    assert.match(r.properties.番号, /^F[0-9]{3,}$/, '指摘ごとの人が読む通し番号');
    assert.ok(r.message.text.length > 0);
    assert.ok(r.locations[0].physicalLocation.artifactLocation.uri.length > 0);
  }
  const nums = results.map((r) => r.properties.番号);
  assert.deepEqual([...nums].sort(), nums.map((_, i) => `F${String(i + 1).padStart(3, '0')}`), '番号は F001 から欠けずに並ぶ');
  const dbr = openLedger(dbFile);
  assert.equal(sql, dumpLedgerSql(dbr), '受入条件 13: spec.sql は spec.db の .dump と同じ文字');
  dbr.close();
  const v = verifyLedgerHtml(html);
  assert.deepEqual(v.errors, [], '8 列、上の 1 行、外のファイルを読まない、表の外の文');
  assert.equal(v.要確認, counts.要確認の件数);
  assert.equal(v.仕様, counts.仕様の件数);
  const modal = JSON.parse(/<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(html)[1]).detail['REQ-0001'].基本設計.map((x) => x[2]).join('\n');
  assert.ok(modal.includes('承認したときの中身: B-01 | 貸出の受付画面で、会員証と本のバーコードを読み取る | 根拠: R-01'), `承認したときの中身: ${modal}`);
  assert.ok(modal.includes('会員証と本のバーコードを読み取って確かめる'), '今の中身');
  assert.ok(modal.includes('承認 2026-12-01 鈴木'), '承認した日と人');

  // 3. 中身が違うファイルがあって --overwrite がないときは、書かずに終了コード 4 で、上書きするパスを出す
  fs.writeFileSync(path.join(spec, '仕様管理票.html'), '古い中身');
  const before = bytes(spec);
  const w2 = runScript('write-results.mjs', [spec]);
  assert.equal(w2.status, 4);
  assert.deepEqual(w2.stdout.trim().split('\n'), [path.join(spec, '仕様管理票.html')]);
  assert.deepEqual(bytes(spec), before, '書かない');
  const w3 = runScript('write-results.mjs', [spec, '--overwrite']);
  assert.equal(w3.status, 0, w3.stderr);
  assert.deepEqual(JSON.parse(w3.stdout).書いたファイルの一覧, [path.join(spec, '仕様管理票.html')], '中身が違うファイルだけを書く');
  assert.equal(JSON.parse(w3.stdout).変更なしのパスの一覧.length, 2);
  assert.equal(fs.readFileSync(path.join(spec, '仕様管理票.html'), 'utf8'), html);
  // 4. 3 つとも同じ中身のときは、書かずに終了コード 3(--overwrite の有無によらない)
  for (const args of [[spec], [spec, '--overwrite']]) {
    const w = runScript('write-results.mjs', args);
    assert.equal(w.status, 3, args.join(' '));
    assert.deepEqual(JSON.parse(w.stdout).書いたファイルの一覧, []);
    assert.equal(JSON.parse(w.stdout).変更なしのパスの一覧.length, 3);
  }
  // 5. 同じ spec.db なら同じ中身。2 回目の回では、前の回の指摘にあるものが unchanged になる
  upto(root, spec);
  const w4 = runScript('write-results.mjs', [spec]);
  assert.equal(w4.status, 4, 'spec.sql は、回が増えて変わる');
  assert.equal(runScript('write-results.mjs', [spec, '--overwrite']).status, 0);
  const second = JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8')).runs[0].results;
  assert.equal(second.length, results.length);
  assert.ok(second.every((r) => r.baselineState === 'unchanged'), '前の回と同じ指摘は unchanged');
  assert.deepEqual(second.map((r) => r.properties.番号), nums, '前の回に同じ fpTarget の指摘があれば、前の回の番号を引き継ぐ');
  edit(root, 'docs/要件/貸出業務.md', '| R-04 | 貸出の履歴を、会員が自分で見られる | 画面は別に決める |\n', '');
  upto(root, spec);
  assert.equal(runScript('write-results.mjs', [spec, '--overwrite']).status, 0);
  const third = JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8')).runs[0].results;
  assert.ok(third.some((r) => r.baselineState === 'new') && third.some((r) => r.baselineState === 'unchanged'));
  // 前の回にあり今の回にない指摘は absent で、前の回の記録の中身(規則、引用、指紋)を持ち、results の最後に並ぶ
  const absent = third.filter((r) => r.baselineState === 'absent');
  assert.ok(absent.length > 0, '消えた要件の抜けは absent');
  assert.deepEqual(third.slice(third.length - absent.length), absent, 'absent は最後');
  const maxNo = Math.max(...nums.map((n) => Number(n.slice(1))));
  for (const r of third) {
    if (r.baselineState === 'new') assert.ok(Number(r.properties.番号.slice(1)) > maxNo, '新しい指摘の番号は、前の回までの最大の番号の次から');
    else assert.ok(nums.includes(r.properties.番号), '引き継いだ指摘と absent は、前の回の番号');
  }
  assert.equal(new Set(third.map((r) => r.properties.番号)).size, third.length, '番号は重ならない');
  for (const r of absent) {
    assert.ok(r.ruleId && r.message.text && r.partialFingerprints['fileQuote/v1'] && r.partialFingerprints['fileQuoteTarget/v1']);
    assert.ok(r.locations[0].physicalLocation.region.snippet.text.length > 0, '前の回の引用');
  }
  const thirdDb = openLedger(dbFile);
  const thirdCounts = JSON.parse(thirdDb.prepare('SELECT reading_config AS j FROM run ORDER BY run_id DESC LIMIT 1').get().j).検査の結果;
  thirdDb.close();
  assert.equal(third.length - absent.length, thirdCounts.抜け + thirdCounts.ずれ, 'absent を除いた件数が、抜けとずれの合計');
  // 4 つの状態: fpTarget が前の回にあり fp が違えば updated、同じなら unchanged、前の回にない指摘は new、今の回にない指摘は absent
  const f = (t, fp) => ({ rule: 'spec-gap', file: 'a.md', line: 1, quote: 'q', message: 'm', fp, fpTarget: t });
  const states = buildSarif([f('t1', 'x'), f('t2', 'y'), f('t3', 'z')], new Map([['t1', f('t1', 'old')], ['t2', f('t2', 'y')], ['t4', f('t4', 'w')], ['t5', null]])).runs[0].results.map((r) => r.baselineState);
  assert.deepEqual(states, ['updated', 'unchanged', 'new', 'absent'], '指紋だけの古い回の指摘(t5)は、中身がないので absent に足さない');
  assert.ok(buildSarif([f('t1', 'x')], null).runs[0].results.every((r) => r.baselineState === 'new'));

  // 6. 受入条件: 同じ入力と同じ前の回なら、2 回独立に流しても同じ 3 つのファイル
  const mk = (name) => {
    const r = path.join(tmp, name, 'p');
    writeLoanSample(r);
    const s = path.join(tmp, name, '仕様管理');
    const d = buildBaseline(r, s);
    approveLink(d, 'req_basic_link', 'REQ-0001', 'BD-0001');
    edit(r, 'docs/基本設計/貸出.md', '会員証と本のバーコードを読み取る', '会員証と本のバーコードを読み取って確かめる');
    upto(r, s);
    assert.equal(runScript('write-results.mjs', [s]).status, 0);
    return s;
  };
  const a = mk('a');
  const b = mk('b');
  for (const n of names) assert.ok(fs.readFileSync(path.join(a, n)).equals(fs.readFileSync(path.join(b, n))), `${n} は、同じ入力なら同じ中身`);
  assert.ok(!fs.readFileSync(path.join(a, '仕様管理票.html'), 'utf8').includes(tmp), '一時フォルダのパスを持たない');

  // 7. 異常: 検査の結果がない spec.db、引数の誤り、node:sqlite を使えない版
  const specN = path.join(tmp, 'specN');
  buildBaseline(rootC, specN);
  const noResult = runScript('write-results.mjs', [specN]);
  assert.equal(noResult.status, 1);
  assert.match(noResult.stderr, /理由: .*検査の結果がない/);
  assert.equal(runScript('write-results.mjs', []).status, 2);
  assert.equal(runScript('write-results.mjs', [spec, '--x']).status, 2);
  assert.equal(runScript('write-results.mjs', [spec], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 2);
  console.log('write-results.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
