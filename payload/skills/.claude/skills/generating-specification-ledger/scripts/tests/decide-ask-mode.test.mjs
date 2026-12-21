#!/usr/bin/env node
// 目的: decide-ask-mode.mjs が、pending の行と、承認したときの両端の指紋が今の中身と違う承認(聞き直し)を承認の候補に集め、候補の件数で聞き方(なし、ユーザー確認、番号付きの一覧、組)を決め、前の回がなく候補が 51 件以上のときに「初回で多いか」を「はい」にし、今の回で「今は決めない」と答えた候補を除くことを確かめる
// 引数: なし
// 読むもの: ../decide-ask-mode.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { askModeOf, collectCandidates } from '../decide-ask-mode.mjs';
import { addRun, createLedger, openLedger } from '../ledger-db.mjs';
import { runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { addParsedSources, buildMarksScenario, tmpDir } from './ledger-fixture.mjs';
import { insertUnansweredPending } from '../find-unanswered-items.mjs';

// 形の確かめは Ajv を使うので、.tools/ に Ajv 一式がそろわないときは、理由を出して飛ばす
if (AJV_SKIP) {
  console.log(`decide-ask-mode.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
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
  assert.ok(collectCandidates(ds).some((c) => c.元.表 === 'no_downstream' && c.元.上流 === 'REQ-0003' && /下流に書かない/.test(c.質問の文)));
  ds.close();
  assert.equal(runScript('decide-ask-mode.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('decide-ask-mode.mjs', []).status, 2);
  console.log('decide-ask-mode.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
