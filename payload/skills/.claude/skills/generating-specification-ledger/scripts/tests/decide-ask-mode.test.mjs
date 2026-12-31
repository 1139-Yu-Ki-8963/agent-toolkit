#!/usr/bin/env node
// 目的: decide-ask-mode.mjs が、pending の行と、承認したときの両端の指紋が今の中身と違う承認(聞き直し)を承認の候補に集め、候補の件数で聞き方(なし、ユーザー確認、番号付きの一覧、組)を決め、前の回がなく候補が 51 件以上のときに「初回で多いか」を「はい」にし、今の回で「今は決めない」と答えた候補を除くことを確かめる。聞き直しの文が違いの少し前から出て工程の名前を持ち、答えが答えた工程だけに反映されることも確かめる
// 引数: なし
// 読むもの: ../decide-ask-mode.mjs と、見本の準備と結果の確かめに使う ../find-unanswered-items.mjs、../apply-answers.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { askModeOf, collectCandidates } from '../仕様台帳.mjs';
import { addRun, createLedger, fingerprint, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { addParsedSources, buildMarksScenario, tmpDir } from './ledger-fixture.mjs';
import test from 'node:test';
import { insertUnansweredPending } from '../仕様台帳.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('decide-ask-mode', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('decide-ask-mode-');
try {
  // 件数と聞き方
  const mode = [[0, 'なし'], [1, 'ユーザー確認'], [4, 'ユーザー確認'], [5, '番号付きの一覧'], [10, '番号付きの一覧'], [11, '組'], [60, '組']];
  for (const [n, m] of mode) assert.equal(askModeOf(n), m, `${n} 件`);
  const run = (work) => { const r = runScript('decide-ask-mode.mjs', [work]); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const make = (name, n, scenario = false) => {
    const work = path.join(tmp, name);
    fs.mkdirSync(work, { recursive: true });
    let db;
    if (scenario) {
      db = buildMarksScenario(path.join(work, 'spec.db')).db;
      db.exec('DELETE FROM pending');
      db.exec("DELETE FROM req_basic_link WHERE origin = '承認'");
      db.exec("DELETE FROM test_link WHERE origin = '承認'");
    } else {
      db = createLedger(path.join(work, 'spec.db'));
      addRun(db, '{}');
      addParsedSources(db);
    }
    for (let i = 1; i <= n; i++) db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('下流なしの案', '基本設計', ?, ?, NULL, ?, '{}')").run(i % 2 ? 'REQ-0001' : 'REQ-0002', `X-${i}`, `質問 ${i}`);
    // 案に入らなかった記載の候補は、「今は決めない」の答えを出した扱いにして、足した件数の候補だけを数える
    insertUnansweredPending(db);
    db.exec(`UPDATE pending SET detail = '{"deferred":true}' WHERE detail LIKE '%"組":null%'`);
    return { work, db };
  };
  for (const [n, m] of mode.slice(0, 5)) {
    const { work, db } = make(`a${n}`, n);
    db.close();
    const out = run(work);
    assert.equal(out.聞き方, m);
    assert.equal(out.候補.length, n);
    assert.equal(out.初回で多いか, 'いいえ');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, '承認の候補の一覧.json'), 'utf8')), out, '一覧のファイルと標準出力が同じ');
    if (n > 0) assert.deepEqual(out.候補.map((c) => c.候補の番号), Array.from({ length: n }, (_, i) => i + 1));
    if (m === '番号付きの一覧') {
      assert.match(out.質問の文, /承認 1,2 却下 3 今は決めない 4/);
      assert.equal(out.質問の文.split('\n').length, n + 1, '見出しの行と、候補ごとの 1 行');
      // 候補が 1 行を丸ごと使うことを確かめるため、前後を \n で挟み、点と角括弧は文字として合わせる
      assert.match(out.質問の文, /\n1\. \[下流なしの案\] 質問 1\n/);
    } else assert.equal(out.質問の文, undefined);
  }
  // 前の聞き方の答えの文は、候補の番号が変わるので、集め直すときに消す
  const { work: wa, db: da } = make('stale', 1);
  da.close();
  fs.mkdirSync(path.join(wa, '答え'));
  fs.writeFileSync(path.join(wa, '答え', '候補1.txt'), '承認する');
  fs.writeFileSync(path.join(wa, '組の一覧.json'), '{}');
  run(wa);
  assert.ok(!fs.existsSync(path.join(wa, '答え')) && !fs.existsSync(path.join(wa, '組の一覧.json')));
  // 候補の中身: 種類、機能、質問の文、元
  const { work: w1, db: d1 } = make('b', 2, true);
  d1.close();
  const c1 = run(w1).候補[0];
  assert.deepEqual([c1.種類, c1.機能, c1.質問の文, c1.元.表], ['下流なしの案', '貸出', '質問 1', 'pending']);
  // 前の回がなく 51 件以上のとき「初回で多いか」が「はい」。50 件では、いいえ。前の回があるときは、51 件でも、いいえ
  const { work: w50, db: d50 } = make('c50', 50); d50.close();
  assert.equal(run(w50).初回で多いか, 'いいえ');
  const { work: w51, db: d51 } = make('c51', 51);
  d51.close();
  assert.equal(run(w51).初回で多いか, 'はい', '回が 1 件(前の回がない)で、候補が 51 件');
  const dbRun = openLedger(path.join(w51, 'spec.db'));
  addRun(dbRun, '{}');
  dbRun.close();
  assert.equal(run(w51).初回で多いか, 'いいえ', '前の回があるとき');
  // 今の回で「今は決めない」と答えた候補(detail に deferred)は、集めない
  const { work: wd, db: dd } = make('d', 3);
  dd.prepare("UPDATE pending SET detail = '{\"deferred\":true}' WHERE pending_id = 2").run();
  dd.close();
  assert.deepEqual(run(wd).候補.map((c) => c.質問の文), ['質問 1', '質問 3']);
  // 承認したときの両端の指紋が今の中身と違う承認は、聞き直しの候補。使わずに、その分だけ聞き直す
  const { db: ds } = buildMarksScenario(path.join(tmp, 's.db'));
  ds.exec('DELETE FROM pending');
  const stale = collectCandidates(ds);
  const kinds = stale.map((c) => `${c.種類}|${c.元.表}|${c.元.上流}|${c.元.下流 ?? ''}`);
  assert.deepEqual(kinds, ['聞き直し|req_basic_link|REQ-0007|BD-0005', '聞き直し|test_link|DD-00006|u12']);
  assert.match(stale[0].質問の文, /承認したあとに記載が変わりました/);
  assert.match(stale[0].質問の文, /BD-0005 の承認したときの文: 「残っていない」、今の文: 「BD-0005 の今の文」/);
  // 「書かない」の承認で、承認したときの指紋が今と違うもの
  ds.prepare("UPDATE no_downstream SET fp_at_approval = 'ちがう' WHERE no = 'REQ-0003'").run();
  // 工程の名前が見本の並びで変わっても合うようにするため、質問の文が「<工程>に書かない」の承認を聞き直す文であることだけを、正規表現で確かめる
  assert.ok(collectCandidates(ds).some((c) => c.元.表 === 'no_downstream' && c.元.上流 === 'REQ-0003' && /「[^」]+に書かない」/.test(c.質問の文)));
  // 同じ仕様で工程が違う 2 つの「書かない」の聞き直しは、文が違い、答えは答えた工程だけに反映される
  ds.exec('DELETE FROM no_downstream');
  for (const layer of ['詳細設計', '結合テスト']) ds.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval) VALUES('BD-0001', ?, 'ちがう')").run(layer);
  const two = collectCandidates(ds).filter((c) => c.元.表 === 'no_downstream');
  assert.equal(two.length, 2);
  assert.notEqual(two[0].質問の文, two[1].質問の文);
  assert.ok(two[0].質問の文.includes(`「${two[0].元.工程}に書かない」`) && two[1].質問の文.includes(`「${two[1].元.工程}に書かない」`));
  // 後ろだけが違う長い文の聞き直しは、承認したときの文と今の文が違って見える
  const head = '返却日は、貸出日から数えて14日以内の日付を入力する。'.repeat(3);
  const before = `${head}延滞のときは、窓口で手続きする`;
  const after = `${head}延滞のときは、Web で手続きする`;
  ds.prepare("INSERT INTO entry_version(spec_no, run_id, doc, line, heading, text, fp) VALUES('BD-0005', 2, 'docs/b.md', 1, '見出し', ?, ?)").run(before, fingerprint(before));
  ds.prepare("UPDATE req_basic_link SET bd_fp = ? WHERE req = 'REQ-0007'").run(fingerprint(before));
  ds.prepare("UPDATE basic_design SET text = ?, fp = ? WHERE spec_no = 'BD-0005'").run(after, fingerprint(after));
  const long = collectCandidates(ds).find((c) => c.元.表 === 'req_basic_link').質問の文;
  // 長い文を短くしたあとも、2 つの文が違って見えることを比べるため、質問の文から、承認したときの文と今の文を取り出す
  const [, a, b] = /BD-0005 の承認したときの文: 「(.*?)」、今の文: 「(.*?)」/.exec(long);
  assert.notEqual(a, b);
  assert.ok(a.startsWith('...') && a.includes('延滞のときは、窓口'), a);
  assert.ok(b.startsWith('...') && b.includes('延滞のときは、Web'), b);
  ds.close();
  const wl = path.join(tmp, 'layers');
  fs.mkdirSync(path.join(wl, '答え'), { recursive: true });
  const dl = buildMarksScenario(path.join(wl, 'spec.db')).db;
  dl.exec('DELETE FROM no_downstream');
  for (const layer of ['詳細設計', '結合テスト']) dl.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval) VALUES('BD-0001', ?, 'ちがう')").run(layer);
  const cands = collectCandidates(dl).filter((c) => c.元.表 === 'no_downstream').map((c, i) => ({ ...c, 候補の番号: i + 1 }));
  dl.close();
  fs.writeFileSync(path.join(wl, '承認の候補の一覧.json'), JSON.stringify({ 候補: cands, 聞き方: 'ユーザー確認', 初回で多いか: 'いいえ' }));
  for (const c of cands) fs.writeFileSync(path.join(wl, '答え', `候補${c.候補の番号}.txt`), c.元.工程 === '結合テスト' ? '却下する' : '承認する');
  const applied = runScript('apply-answers.mjs', [wl]);
  assert.equal(applied.status, 0, applied.stderr);
  const after2 = openLedger(path.join(wl, 'spec.db'));
  assert.deepEqual(after2.prepare("SELECT layer FROM no_downstream WHERE no = 'BD-0001'").all().map((x) => x.layer), ['詳細設計']);
  after2.close();
  assert.equal(runScript('decide-ask-mode.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('decide-ask-mode.mjs', []).status, 2);
  console.log('decide-ask-mode.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
