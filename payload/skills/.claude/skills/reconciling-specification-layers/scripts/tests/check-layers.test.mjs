#!/usr/bin/env node
// 目的: check-layers.mjs が、今の文書、コード、テストと spec.db の比べ(temp の表と固定の SQL)で、変えない入力では前の回と同じ疎通の記号、承認のあとに文が変わったつながりは ✕、文書から消えた要件は孤立の ✕、同じ仕様かの問い合わせ中は ✕、空の欄は左の列に ✕ がある欄だけ、抜けは抜けが始まった列でだけ数え、結果の 4 つの件数(要確認、仕様、抜け、ずれ)と指紋を回のテーブルに書くことと、疎通の記号を決める処理が AI の出力を読まないことを確かめる
// 引数: なし
// 読むもの: ../check-layers.mjs、../decide-marks.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLS, decideMarks, markOf, needCheck, summarize } from '../../../共通/scripts/台帳の部品.mjs';
import { fileQuote } from '../../../共通/scripts/fingerprint.mjs';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { readRunRecord } from '../仕様台帳の検査.mjs';
import { RULES, evaluate } from '../仕様台帳の検査.mjs';
import { dropCurrentView } from '../仕様台帳の検査.mjs';
import { approveLink, buildBaseline, inputArgs, runScript, writeCleanProject } from './pipeline-helper.mjs';
import { put, tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('check-layers', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('check-layers-');
const edit = (root, rel, from, to) => {
  const f = path.join(root, rel);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes(from), `${rel} に ${from} がある`);
  // 今の文書やコードを前の回と違う中身にするために、文の 1 か所だけを置き換える
  fs.writeFileSync(f, t.replace(from, to));
};
const flow = (root, spec) => {
  for (const [name, args] of [['read-current-entries.mjs', [spec, ...inputArgs(root), '--overwrite']], ['check-layers.mjs', [spec]]]) {
    const r = runScript(name, args);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    if (name === 'check-layers.mjs') return JSON.parse(r.stdout).検査の結果;
  }
  return null;
};
// 今の文書と比べた疎通の記号(temp の表を作って決める)と指摘の一覧
const evalOf = (spec) => {
  const db = openLedger(path.join(spec, 'spec.db'));
  const r = evaluate(db);
  dropCurrentView(db);
  // いちばん新しい回(検査した回)の行を取るために、回の番号の大きい順に並べて 1 行目を選ぶ
  const last = db.prepare('SELECT run_id, reading_config FROM run ORDER BY run_id DESC LIMIT 1').get();
  const run = JSON.parse(last.reading_config);
  const records = readRunRecord(db, last.run_id).指摘の記録 ?? [];
  db.close();
  return { ...r, run, records };
};
const invariants = (marks) => {
  for (const [req, a] of marks) {
    assert.equal(a.length, 6, req);
    a.forEach((s, i) => {
      assert.ok(['●', '−', '✕', '', '対象外'].includes(markOf(s)), `${req} の ${COLS[i]} の疎通の記号`);
      if (markOf(s) === '') assert.ok(a.slice(0, i).some(needCheck), `${req} の ${COLS[i]} が空なのに、左の列に ✕ がない`);
    });
  }
};
try {
  // 1. 変えない入力: 疎通の記号が前の回と同じ。抜けの件数は、抜けが始まった列だけを数える
  const root = path.join(tmp, 'p');
  writeLoanSample(root);
  const spec = path.join(tmp, '仕様管理');
  buildBaseline(root, spec);
  const bdb = openLedger(path.join(spec, 'spec.db'));
  const baseMarks = decideMarks(bdb);
  const baseSum = summarize(baseMarks);
  bdb.close();
  const res = flow(root, spec);
  const e1 = evalOf(spec);
  assert.deepEqual([...e1.marks], [...baseMarks], '変えない入力では、前の回と同じ疎通の記号');
  invariants(e1.marks);
  assert.deepEqual(res, { 要確認の件数: baseSum.要確認, 仕様の件数: baseSum.仕様, 抜けの件数: e1.抜け, ずれの件数: 0 });
  let gapCells = 0;
  for (const a of e1.marks.values()) gapCells += a.filter((s) => s === 4).length;
  assert.equal(e1.抜け, gapCells, '抜けは、重さ 4 の欄(抜けが始まった列)だけを数える。重さ 5(たどれない欄)は数えない');
  assert.equal(e1.findings.filter((f) => f.rule === 'spec-gap').length, gapCells);
  assert.ok([...e1.marks.values()].some((a) => a.includes(5)), '見本は、たどれない欄を持つ');
  // 読んだファイルが 1 本もない工程は対象外で、その列の抜けも指摘も出さない
  {
    const r2 = path.join(tmp, 'na');
    writeLoanSample(r2);
    const s2 = path.join(tmp, '仕様管理na');
    buildBaseline(r2, s2);
    fs.rmSync(path.join(r2, 'tests/integration'), { recursive: true });
    flow(r2, s2);
    const na = evalOf(s2);
    for (const a of na.marks.values()) assert.equal(a[4], 6, '結合テストの列は対象外');
    // 結合テストの工程の指摘は、指す欄の終わりか文に「結合テスト」を持つので、どちらかに語があるものを選び、1 件もないことを確かめる
    assert.deepEqual(na.findings.filter((f) => f.target.endsWith(':結合テスト') || /結合テスト/.test(f.message)), []);
  }
  // 途中の工程(詳細設計、基本設計)のフォルダがないときは、その工程の抜けもずれも出さない。最初からない場合と、前の回にはあって消えた場合の両方
  for (const [dir, col] of [['詳細設計', 1], ['基本設計', 0]]) {
    for (const when of ['最初から', '前の回のあと']) {
      const r3 = path.join(tmp, `na-${dir}-${when}`);
      writeLoanSample(r3);
      const s3 = path.join(tmp, `仕様管理-${dir}-${when}`);
      if (when === '最初から') fs.rmSync(path.join(r3, 'docs', dir), { recursive: true });
      const specDb = buildBaseline(r3, s3);
      if (when === '前の回のあと') {
        // 承認済みのつながりを持つ工程が消える
        const db = openLedger(specDb);
        db.exec("UPDATE req_basic_link SET req_fp = req_fp || 'x'");
        db.exec("UPDATE basic_detail_link SET bd_fp = bd_fp || 'x'");
        db.close();
        fs.rmSync(path.join(r3, 'docs', dir), { recursive: true });
      }
      flow(r3, s3);
      const got = evalOf(s3);
      const label = `${dir}がない(${when})`;
      for (const a of got.marks.values()) assert.equal(a[col], 6, `${label}の列は対象外`);
      assert.deepEqual(got.findings.filter((f) => f.rule === 'spec-orphan' || f.target.endsWith(`:${dir}`) || f.message.includes(dir)).map((f) => f.message), [], label);
    }
  }
  // 承認済みのつながりを持つ工程(コード)が消えても、対象外になり、ずれにしない
  {
    const r4 = path.join(tmp, 'na-code');
    writeCleanProject(r4);
    const s4 = path.join(tmp, '仕様管理-na-code');
    const specDb = buildBaseline(r4, s4);
    assert.ok(approveLink(specDb, 'detail_code_link', 'DD-00001') > 0, '承認済みのコードのつながりがある');
    // フォルダは残し、中のファイルだけをなくす
    fs.rmSync(path.join(r4, 'src'), { recursive: true });
    fs.mkdirSync(path.join(r4, 'src'));
    flow(r4, s4);
    const got = evalOf(s4);
    for (const a of got.marks.values()) assert.equal(a[2], 6, 'コードの列は対象外');
    // コードの工程の指摘は、文に「関数」か「コード」を持つので、どちらかの語で選び、1 件もないことを確かめる
    assert.deepEqual(got.findings.filter((f) => /関数|コード/.test(f.message)).map((f) => f.message), []);
  }
  // 回のテーブルに、4 つの件数と指紋が書かれる(受入条件 14 が指摘の件数を数える元)
  assert.deepEqual({ ...e1.run.検査の結果, 'fileQuoteTarget/v1': undefined }, { 要確認: baseSum.要確認, 仕様: baseSum.仕様, 抜け: e1.抜け, ずれ: 0, 'fileQuoteTarget/v1': undefined });
  assert.equal(e1.run.検査の結果['fileQuoteTarget/v1'].length, new Set(e1.findings.map((f) => f.fpTarget)).size);
  assert.equal(e1.run.検査の結果['fileQuoteTarget/v1'].length, e1.findings.length, '指紋は、指摘 1 件ずつに 1 つ(重ならない)');
  assert.ok(e1.run.読んだ件数, '読んだ件数も残る');
  assert.ok(!Object.hasOwn(e1.run, '指摘の記録'), '指摘の記録(引用の文)を run の JSON に書かない');
  assert.deepEqual(e1.records.map((x) => x.番号), e1.findings.map((_, i) => `F${String(i + 1).padStart(3, '0')}`), '指摘の記録は、人が読む通し番号 F001 から持つ');
  assert.deepEqual(e1.findings.map((f) => f.番号), e1.records.map((x) => x.番号), '今の検査の指摘の番号は、記録の番号と同じ');
  // 前の版の 16 桁の指紋が混ざっていないことを確かめるために、作り方の版 fileQuote/v1: と 16 進数の 32 字の形で見る
  for (const f of e1.findings) assert.ok(RULES[f.rule] && f.message && /^fileQuote\/v1:[0-9a-f]{32}$/.test(f.fp) && f.fp === fileQuote(f.file, f.quote) && f.fpTarget.length === 16 && f.fp !== f.fpTarget);

  // 2. 承認のあとに文が変わったつながり(承認したときの両端の指紋が今の中身と違う)は ✕ で、ずれ 1 件
  const root2 = path.join(tmp, 'p2');
  writeLoanSample(root2);
  const spec2 = path.join(tmp, 'spec2');
  const db2File = buildBaseline(root2, spec2);
  assert.equal(approveLink(db2File, 'req_basic_link', 'REQ-0001', 'BD-0001'), 1);
  const b2 = openLedger(db2File);
  const base2 = decideMarks(b2);
  const want = base2.get('REQ-0001');
  assert.deepEqual(want, [1, 1, 4, 1, 1, 1], '前の回の REQ-0001 は、DD-00003 の関数がなくコードの欄が抜け');
  b2.close();
  edit(root2, 'docs/基本設計/貸出.md', '会員証と本のバーコードを読み取る', '会員証と本のバーコードを読み取って確かめる');
  const res2 = flow(root2, spec2);
  const e2 = evalOf(spec2);
  assert.equal(e2.marks.get('REQ-0001')[0], 3, '承認のあとの変更の欄');
  assert.ok(needCheck(e2.marks.get('REQ-0001')[0]));
  assert.deepEqual(e2.marks.get('REQ-0001').slice(1), want.slice(1), '番号でつながるほかの欄は、今の中身でつなぎ直すので疎通のまま');
  const drift = e2.findings.filter((f) => f.rule === 'spec-drift');
  assert.equal(drift.length, 1);
  assert.ok(drift[0].message.includes('REQ-0001 と BD-0001 のつながりが、承認したときと違う'), drift[0].message);
  assert.equal(res2.ずれの件数, 1);
  assert.equal(res2.抜けの件数, e1.抜け, '抜けの件数は、変わらない');
  invariants(e2.marks);

  // 3. 文書から消えた要件は孤立の ✕(6 列とも ✕)で、抜け 1 件。孤立の番号は使い回されない
  const root3 = path.join(tmp, 'p3');
  writeLoanSample(root3);
  const spec3 = path.join(tmp, 'spec3');
  buildBaseline(root3, spec3);
  edit(root3, 'docs/要件/貸出業務.md', '| R-04 | 貸出の履歴を、会員が自分で見られる | 画面は別に決める |\n', '');
  const res3 = flow(root3, spec3);
  const e3 = evalOf(spec3);
  assert.deepEqual(e3.marks.get('REQ-0004'), [4, 4, 4, 4, 4, 4]);
  assert.equal(e3.findings.filter((f) => f.rule === 'spec-orphan').length, 1);
  assert.equal(e3.findings.filter((f) => f.target.startsWith('REQ-0004:')).length, 1, '孤立の要件は、列ごとに数えず 1 件');
  assert.equal(e3.抜け, e1.抜け - e1.findings.filter((f) => f.target.startsWith('REQ-0004:')).length + 1);
  assert.equal(res3.仕様の件数, 7, '消えた仕様も、仕様の件数に残る');
  const d3 = openLedger(path.join(spec3, 'spec.db'));
  assert.equal(d3.prepare('SELECT COUNT(*) AS n FROM requirement').get().n, 7);
  d3.close();

  // 4. 同じ仕様かの問い合わせ中は ✕。承認済みのコードのつながりで、関数の中身が変わると ✕(ずれ)、関数が消えると ✕
  const root4 = path.join(tmp, 'p4');
  writeCleanProject(root4);
  put(root4, 'docs/要件/b.md', '# 機能 B\n\n## 要件\n\n- 返却を受け付ける\n');
  put(root4, 'docs/基本設計/b.md', '# 機能 B の基本設計\n\n## 設計\n\n- 返却の受付画面を出す。根拠: REQ-0002\n');
  const spec4 = path.join(tmp, 'spec4');
  const db4File = buildBaseline(root4, spec4);
  assert.equal(approveLink(db4File, 'detail_code_link', 'DD-00001'), 1);
  edit(root4, 'docs/要件/b.md', '返却を受け付ける', '返却を窓口で受け付ける');
  edit(root4, 'src/a.ts', 'return card;', 'return card.trim();');
  const res4 = flow(root4, spec4);
  const e4 = evalOf(spec4);
  const reqB = [...e4.marks.keys()].find((k) => k !== 'REQ-0001');
  assert.equal(e4.marks.get('REQ-0001')[2], 3, '承認したときの関数の指紋が今と違うコードの欄');
  assert.equal(e4.findings.filter((f) => f.rule === 'spec-drift').length, 1);
  assert.ok(e4.findings.some((f) => f.rule === 'spec-pending' && f.target.startsWith(`${reqB}:`)), '同じ仕様かの問い合わせ中の指摘');
  assert.equal(e4.marks.get(reqB)[0], 2, '問い合わせ中の欄');
  assert.equal(res4.ずれの件数, 2);
  fs.writeFileSync(path.join(root4, 'src/a.ts'), '// 関数を消した\n');
  flow(root4, spec4);
  const e5 = evalOf(spec4);
  assert.equal(e5.marks.get('REQ-0001')[2], 3, '承認した関数が今のコードにないとき(承認のつながりを使わず ✕)');
  // 文の前半は仕様の番号で変わるので、変わらない後半だけを探す。丸括弧は、文字として探すために \ を付ける
  assert.ok(e5.findings.some((f) => /つながりが、承認したときと違う\(関数が今にない\)/.test(f.message)));

  // 5. 疎通の記号を決める処理は、固定の SQL だけで、AI の出力と外部を読まない
  const here = path.dirname(fileURLToPath(import.meta.url));
  // まとめた 1 本の中の、部の行(// ======== <部の名前>)から次の部の行までを、その部の文とする
  const part = (file, name) => fs.readFileSync(path.join(here, '..', file), 'utf8').split(`// ======== ${name}\n`)[1].split('// ======== ')[0];
  const layersSrc = part('仕様台帳の検査.mjs', 'check-layers');
  for (const [name, src] of [['check-layers', layersSrc], ['decide-marks', part('台帳の部品.mjs', 'decide-marks')]]) {
    for (const word of ['child_process', 'fetch(', 'process.env', 'ev' + 'al(', 'new Fun' + 'ction']) assert.ok(!src.includes(word), `${name} が ${word} を持たない`);
  }
  // 文書の文が SQL として実行される書き方が混ざったら落ちるように、prepare か exec に渡すテンプレート文字列の中の、値の埋め込み($ と波括弧)を探す
  assert.ok(!/db\.(?:prepare|exec)\(`[^`]*\$\{/.test(layersSrc), 'SQL に値を文字列で組み込まない');

  // 6. 異常: 今の回を書いていない spec.db、node:sqlite を使えない版、引数の誤り
  const spec6 = path.join(tmp, 'spec6');
  buildBaseline(root3, spec6);
  const noRun = runScript('check-layers.mjs', [spec6]);
  assert.equal(noRun.status, 1);
  // 文の途中に入る、流すたびに変わるパスを、どの文字でもよいことにして探す
  assert.match(noRun.stderr, /理由: .*今の回がない/);
  assert.ok(noRun.stderr.includes('ユーザーが次にすること: '), noRun.stderr);
  // 今の回を書いたあとに、ほかの人が spec.db を変えたときは、その変更を消さないように、書かずに終了コード 1 で止まる。変わっていなければ、続けて 2 回流しても通る
  const spec8 = path.join(tmp, 'spec8');
  buildBaseline(root3, spec8);
  const db8 = path.join(spec8, 'spec.db');
  assert.equal(runScript('read-current-entries.mjs', [spec8, ...inputArgs(root3), '--overwrite']).status, 0);
  const sealed = fs.readFileSync(db8);
  // 前の版のスキルが書いた回は、中身の指紋を持たないので、書かずに止まり、読み直しからやり直すことを出す
  const oldDb = openLedger(db8);
  oldDb.exec("UPDATE run SET reading_config = json_remove(reading_config, '$.書いた中身の指紋')");
  oldDb.close();
  const oldBytes = fs.readFileSync(db8);
  const old = runScript('check-layers.mjs', [spec8]);
  assert.equal(old.status, 1);
  assert.ok(old.stderr.includes('前の版のスキルが書いた回') && old.stderr.includes('step 3-1'), old.stderr);
  assert.ok(fs.readFileSync(db8).equals(oldBytes), '前の版が書いた spec.db を変えない');
  fs.writeFileSync(db8, sealed);
  const editSpecDb = (sql) => { const d = openLedger(db8); d.exec(sql); d.close(); return fs.readFileSync(db8); };
  for (const sql of ["UPDATE requirement SET text = 'ほかの人の変更'", "UPDATE run SET ran_at = 'x'", "INSERT INTO db_meta(key, value) VALUES('x', '1')"]) {
    const edited = editSpecDb(sql);
    const changed = runScript('check-layers.mjs', [spec8]);
    assert.equal(changed.status, 1, sql);
    assert.ok(changed.stderr.includes('の中身が、今の回を書いたあとに変わった') && changed.stderr.includes('ユーザーが次にすること: '), changed.stderr);
    assert.ok(fs.readFileSync(db8).equals(edited), 'spec.db を書かずに残す: ' + sql);
    fs.writeFileSync(db8, sealed);
  }
  for (const n of [1, 2]) assert.equal(runScript('check-layers.mjs', [spec8]).status, 0, `変わっていない spec.db の ${n} 回目`);
  // 前の回の検査の記録が形に合わないときは、前の回の指摘を失ったまま進まずに、終了コード 1 で止まる
  const spec7 = path.join(tmp, 'spec7');
  buildBaseline(root3, spec7);
  const prevDb = openLedger(path.join(spec7, 'spec.db'));
  prevDb.prepare('UPDATE run SET reading_config = ?').run(JSON.stringify({ 検査の結果: { 指紋: ['x'] } }));
  prevDb.close();
  assert.equal(runScript('read-current-entries.mjs', [spec7, ...inputArgs(root3), '--overwrite']).status, 0);
  const badPrev = runScript('check-layers.mjs', [spec7]);
  assert.equal(badPrev.status, 1);
  assert.ok(badPrev.stderr.includes('理由: spec.db の回 1 の検査の記録が形に合わない'), badPrev.stderr);
  assert.ok(badPrev.stderr.includes('ユーザーが次にすること: '), badPrev.stderr);
  assert.equal(runScript('check-layers.mjs', [spec], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 5);
  assert.equal(runScript('check-layers.mjs', []).status, 2);
  assert.equal(runScript('check-layers.mjs', [path.join(tmp, '空')]).status, 1);
  console.log('check-layers.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
