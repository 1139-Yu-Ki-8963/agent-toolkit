#!/usr/bin/env node
// 目的: apply-answers.mjs が、人の答え(ユーザー確認の選択肢、番号付きの一覧の答え、組ごとの答え)を、承認は approval の表に追記だけで残し(承認した中身のハッシュを持つ)、承認したつながりは両端の指紋と approval_id を添えてつながりの表に書き、却下は残して聞き直さず、「今は決めない」は pending に残して今の回で聞き直さず、「同じ仕様」と承認した記載は前の番号を引き継ぎ、読めない答えの候補だけを残して、その番号を標準出力に出すことを確かめる
// 引数: なし
// 読むもの: ../apply-answers.mjs と、見本の準備と結果の確かめに使う ../decide-marks.mjs、../find-unanswered-items.mjs、../find-unlinked-groups.mjs、../check-link-proposals.mjs、../collect-proposals.mjs、../decide-ask-mode.mjs、../決まり/make-answer-html.sql、../write-ledger.mjs、../parse-sources.mjs、../assign-spec-numbers.mjs、../link-by-number.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseAnswerText } from '../仕様台帳.mjs';
import { contentHash, createLedger, addRun, openLedger, DEFAULT_READING } from '../../../共通/scripts/台帳の部品.mjs';
import { decideMarks } from '../../../共通/scripts/台帳の部品.mjs';
import { insertUnansweredPending } from '../仕様台帳.mjs';
import { inputArgs, prepare, runScript, answerHtmlArgs } from './pipeline-helper.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import test from 'node:test';
import { addParsedSources, put, tmpDir } from './ledger-fixture.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('apply-answers', { skip: AJV_SKIP }, async () => {
// 案に入らなかった記載の候補(decide-ask-mode.mjs が足す)を、「今は決めない」の答えを出した扱いにして、確かめたい候補だけを聞く
const deferUnanswered = (w, keep = []) => { const d = openLedger(path.join(w, 'spec.db')); insertUnansweredPending(d); d.prepare(`UPDATE pending SET detail = '{"deferred":true}' WHERE detail LIKE '%"組":null%' AND kind || ' ' || col || ' ' || COALESCE(up_no, down_no) NOT IN (SELECT value FROM json_each(?))`).run(JSON.stringify(keep)); d.close(); };
const tmp = tmpDir('apply-answers-');
const ok = (r) => { assert.equal(r.status, 0, r.stderr + r.stdout); return r; };
const answer = (work, name, text) => put(work, `答え/${name}.txt`, text);
const q = (work, sql, ...a) => { const d = openLedger(path.join(work, 'spec.db')); const rows = d.prepare(sql).all(...a).map((x) => ({ ...x })); d.close(); return rows; };
try {
  // 答えの文の読み方
  const valid = new Set([1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([...parseAnswerText('承認 1,2 却下 3 今は決めない 4', valid)], [[1, '承認'], [2, '承認'], [3, '却下'], [4, '今は決めない'], [5, '今は決めない'], [6, '今は決めない'], [7, '今は決めない']]);
  assert.deepEqual([...parseAnswerText('承認 １-３、６ 却下 ４から５', valid)].map((x) => x.join(':')), ['1:承認', '2:承認', '3:承認', '6:承認', '4:却下', '5:却下', '7:今は決めない']);
  assert.equal(parseAnswerText('承認 1 却下 1', valid)?.get(1), '却下', '同じ番号を 2 回書くと、あとの答え');
  for (const bad of ['', 'はい', '承認', '1,2 承認', '承認 1 却下', '全部 承認 1', '承認 9', '承認 a', '承認 3-1']) assert.equal(parseAnswerText(bad, valid), null, bad);
  assert.ok([...parseAnswerText('今は決めない', valid).values()].every((a) => a === '今は決めない'), '「今は決めない」だけの答えは、全件を決めない');

  // ---- ユーザー確認(4 件): 小さい見本で、案を集め、答える
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  ok(runScript('find-unlinked-groups.mjs', [work]));
  // 根拠のファイルと行は、番号が指す組の記載の欄「場所」と同じ値にする
  const ev = (n, no) => { const v = JSON.parse(runScript('check-link-proposals.mjs', [work, '--show', String(n)]).stdout); const it = [...v.上流の記載, ...v.下流の記載].find((x) => x.番号 === no); const m = /^(.*) ([0-9]+) 行$/.exec(it.場所); return { file: m[1], line: Number(m[2]) }; };
  const up1 = ev(1, 'REQ-0005'); const down1 = ev(1, 'BD-0004');
  put(work, 'つながりの案/1.json', JSON.stringify({ 組の番号: 1, つながりの案: [{ 上流の番号: 'REQ-0005', 下流の番号: 'BD-0004', 上流の根拠のファイル: up1.file, 上流の根拠の行: up1.line, 上流の根拠の引用: '再発行', 下流の根拠のファイル: down1.file, 下流の根拠の行: down1.line, 下流の根拠の引用: '再発行' }], 決まらない問い: [] }));
  ok(runScript('collect-proposals.mjs', [work]));
  // 4 件ちょうどの聞き方を確かめるため、下流なしと上流なしの候補を 3 件だけ残し、残りの記載は、このあと、今は決めない答えを出した扱いにする
  deferUnanswered(work, ['下流なしの案 基本設計 REQ-0003', '下流なしの案 詳細設計 BD-0004', '上流なしの案 コード src/loan.ts::findBook']);
  const ask = JSON.parse(ok(runScript('decide-ask-mode.mjs', [work])).stdout);
  assert.equal(ask.聞き方, 'ユーザー確認');
  assert.deepEqual(ask.候補.map((c) => c.種類), ['つながりの案', '下流なしの案', '下流なしの案', '上流なしの案']);
  // 答えがない候補は、読めない候補として終了コード 0
  const none = runScript('apply-answers.mjs', [work]);
  assert.equal(none.status, 0);
  assert.deepEqual(JSON.parse(none.stdout).読めない候補の番号, [1, 2, 3, 4]);
  answer(work, '候補1', '承認する');
  answer(work, '候補2', '却下する');
  answer(work, '候補3', '今は決めない');
  answer(work, '候補4', '承認する\n');
  const approvalsBefore = q(work, 'SELECT COUNT(*) AS n FROM approval')[0].n;
  const r1 = ok(runScript('apply-answers.mjs', [work]));
  assert.deepEqual(JSON.parse(r1.stdout), { 承認した件数: 2, 却下した件数: 1, 決めなかった件数: 1, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 0 });
  // 承認したつながり: 承認したときの両端の指紋と approval_id を持つ
  const link = q(work, "SELECT l.req, l.bd, l.origin, l.approval_id, l.req_fp = r.fp AS reqsame, l.bd_fp = b.fp AS bdsame FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = 'REQ-0005'")[0];
  assert.deepEqual([link.bd, link.origin, link.reqsame, link.bdsame], ['BD-0004', '承認', 1, 1]);
  // 期待の並びと比べるため、承認を書いた順に並べる
  const ap = q(work, 'SELECT * FROM approval ORDER BY approval_id');
  assert.deepEqual(ap.map((x) => x.kind), ['つながり', '下流なし却下', '上流なし']);
  assert.equal(ap[0].approval_id, link.approval_id);
  assert.deepEqual([ap[0].approved_by, ap[0].approved_at, ap[0].answer_text], ['テストの承認者', '2026-01-01', '承認する']);
  const FP_SQL = { requirement: 'SELECT fp FROM requirement WHERE spec_no = ?', basic_design: 'SELECT fp FROM basic_design WHERE spec_no = ?' };
  const fp = (t, k) => q(work, FP_SQL[t], k)[0].fp;
  assert.equal(ap[0].content_hash, contentHash('つながり', 'REQ-0005', fp('requirement', 'REQ-0005'), 'BD-0004', fp('basic_design', 'BD-0004')), '承認した中身のハッシュ');
  assert.equal(ap[1].content_hash, contentHash('下流なし', 'REQ-0003', fp('requirement', 'REQ-0003'), '基本設計'));
  assert.equal(q(work, 'SELECT COUNT(*) AS n FROM approval')[0].n, approvalsBefore + 3, '承認は追記だけ');
  assert.deepEqual(q(work, 'SELECT no, layer FROM no_upstream'), [{ no: 'src/loan.ts::findBook', layer: 'コード' }]);
  assert.equal(q(work, 'SELECT COUNT(*) AS n FROM no_downstream')[0].n, 0, '却下した案は、承認の表に入らない');
  // 「今は決めない」は pending に残し、✕ のまま。今の回の聞き直しには出さない
  const left = q(work, `SELECT kind, up_no, detail FROM pending WHERE detail <> '{"deferred":true}'`);
  assert.equal(left.length, 1);
  assert.deepEqual([left[0].kind, left[0].up_no, JSON.parse(left[0].detail).deferred], ['下流なしの案', 'BD-0004', true]);
  assert.equal(JSON.parse(ok(runScript('decide-ask-mode.mjs', [work])).stdout).聞き方, 'なし');
  const d = openLedger(path.join(work, 'spec.db'));
  assert.equal(decideMarks(d).get('REQ-0005')[0], 1, '承認したつながりで、基本設計の欄が疎通あり');
  d.close();

  // ---- 番号付きの一覧(5 件)と組(11 件)。読めない組だけが残る
  const synth = (name, n) => {
    const w = path.join(tmp, name);
    fs.mkdirSync(w, { recursive: true });
    const db = createLedger(path.join(w, 'spec.db'));
    const run = addRun(db, JSON.stringify(DEFAULT_READING));
    addParsedSources(db);
    for (let i = 1; i <= n; i++) {
      const no = `REQ-${String(i).padStart(4, '0')}`;
      db.prepare("INSERT INTO requirement(spec_no, doc_no, status, created_run, feature, doc, line, heading, text, fp) VALUES(?, NULL, '有効', ?, NULL, 'd.md', ?, 'h', ?, ?)").run(no, run, i, `要件 ${i}`, `fp${i}`);
      db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('下流なしの案', '基本設計', ?, ?, NULL, ?, ?)").run(no, no, `質問 ${i}`, JSON.stringify({ 上流の指紋: `fp${i}` }));
      // 総合テストへの「書かない」は承認済みにし、候補を基本設計の 1 件ずつだけにする
      db.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval) VALUES(?, '総合テスト', ?)").run(no, `fp${i}`);
    }
    db.close();
    ok(runScript('decide-ask-mode.mjs', [w]));
    return w;
  };
  const w5 = synth('w5', 5);
  answer(w5, '全件', '承認 1,2 却下 3 今は決めない 4');
  assert.deepEqual(JSON.parse(ok(runScript('apply-answers.mjs', [w5])).stdout), { 承認した件数: 2, 却下した件数: 1, 決めなかった件数: 2, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 0 });
  // 期待の並びと比べるため、番号の順に並べる
  assert.deepEqual(q(w5, "SELECT no FROM no_downstream WHERE layer = '基本設計' ORDER BY no").map((x) => x.no), ['REQ-0001', 'REQ-0002']);
  assert.equal(q(w5, "SELECT COUNT(*) AS n FROM pending WHERE detail LIKE '%deferred%'")[0].n, 2);
  assert.equal(q(w5, 'SELECT answer_text FROM approval LIMIT 1')[0].answer_text, '承認 1,2 却下 3 今は決めない 4', '答えの文を 1 字も変えずに残す');
  const w5b = synth('w5b', 5);
  answer(w5b, '全件', 'よく分かりません');
  const un = runScript('apply-answers.mjs', [w5b]);
  assert.equal(un.status, 0);
  assert.equal(q(w5b, 'SELECT COUNT(*) AS n FROM approval')[0].n, 0, '読めない答えは、何も反映しない');
  const w11 = synth('w11', 11);
  const made = ok(runScript('../../共通/scripts/shared/書き出す.mjs', answerHtmlArgs(w11)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(w11, '組の一覧.json'), 'utf8')).組の一覧.length, 2);
  assert.ok(made.stdout.startsWith('**承認の候補を組に分けました**'));
  answer(w11, '組1', '承認 1-10');
  const part = runScript('apply-answers.mjs', [w11]);
  assert.equal(part.status, 0);
  assert.deepEqual(JSON.parse(part.stdout).読めない候補の番号, [11], '答えのない組 2 の候補だけが、読めない');
  assert.equal(q(w11, "SELECT COUNT(*) AS n FROM no_downstream WHERE layer = '基本設計'")[0].n, 10, '読める組の答えは反映する');
  // 読めない候補を聞き直す step 6-1 は、残りの候補だけを集める
  assert.deepEqual(JSON.parse(ok(runScript('decide-ask-mode.mjs', [w11])).stdout).候補.map((c) => c.質問の文), ['質問 11']);
  answer(w11, '全件', '却下 1');
  assert.equal(JSON.parse(ok(runScript('decide-ask-mode.mjs', [w11])).stdout).聞き方, 'ユーザー確認');
  answer(w11, '候補1', 'はい');
  assert.equal(runScript('apply-answers.mjs', [w11]).status, 0, '選択肢の名前でない答えは、読めない');
  answer(w11, '候補1', '却下する');
  assert.equal(JSON.parse(ok(runScript('apply-answers.mjs', [w11])).stdout).却下した件数, 1);

  // ---- 同じ仕様か、聞き直し: 前の回の spec.db を書き、文を変えた 2 回目を流す
  const out = path.join(tmp, '仕様管理');
  const out2 = path.join(tmp, 'work2');
  ok(runScript('write-ledger.mjs', [work, out, '--overwrite']));
  const REQ = path.join(root, 'docs', '要件', '貸出業務.md');
  const BD = path.join(root, 'docs', '基本設計', '貸出.md');
  const reqText = fs.readFileSync(REQ, 'utf8');
  // 「同じ仕様か」の問い合わせが 2 件出る入力を作るため、要件と基本設計の文を 1 か所ずつ、前の回と似た文に書き換える
  fs.writeFileSync(REQ, reqText.replace('再発行を受け付ける', '再発行を受け付けること'));
  fs.writeFileSync(BD, fs.readFileSync(BD, 'utf8').replace('窓口で本人確認をしてから受け付ける', '窓口で本人確認をしてから受け付けること'));
  const rerun = (w, prev) => {
    ok(runScript('parse-sources.mjs', [w, ...inputArgs(root), '--prev', prev]));
    ok(runScript('assign-spec-numbers.mjs', [w]));
    ok(runScript('link-by-number.mjs', [w]));
    deferUnanswered(w);
  };
  rerun(out2, path.join(out, 'spec.db'));
  const ask2 = JSON.parse(ok(runScript('decide-ask-mode.mjs', [out2])).stdout);
  // 候補: 文を変えた 2 つの箇条書き(要件の bullet と、基本設計の bullet)の、同じ仕様かの問い合わせ 2 件
  assert.deepEqual(ask2.候補.map((c) => c.種類), ['同じ仕様か', '同じ仕様か']);
  assert.equal(ask2.聞き方, 'ユーザー確認');
  const reqNo = ask2.候補.find((c) => c.上流の記載 === 'REQ-0005').候補の番号;
  const bdNo = ask2.候補.find((c) => c.上流の記載 === 'BD-0004').候補の番号;
  answer(out2, `候補${reqNo}`, '承認する');
  answer(out2, `候補${bdNo}`, '承認する');
  const r2 = ok(runScript('apply-answers.mjs', [out2]));
  assert.deepEqual(JSON.parse(r2.stdout), { 承認した件数: 2, 却下した件数: 0, 決めなかった件数: 0, 引き継いだ番号の件数: 2, 新しく振った番号の件数: 0 });
  // 受入条件 1: 「同じ仕様」と承認した記載は、前の回と同じ番号のまま、今の文になる
  assert.deepEqual(q(out2, "SELECT status, text FROM requirement WHERE spec_no = 'REQ-0005'").map((x) => `${x.status}|${x.text}`), ['有効|会員証をなくしたときは、再発行を受け付けること']);
  assert.equal(q(out2, "SELECT status FROM basic_design WHERE spec_no = 'BD-0004'")[0].status, '有効');
  assert.equal(q(out2, 'SELECT COUNT(*) AS n FROM entry_now WHERE spec_no IS NULL')[0].n, 0, '答えのあと、番号のない記載がない');
  // 前の回に承認した REQ-0005 と BD-0004 のつながりは、両端の文が変わったので、今の中身と指紋が違う。✕(承認のあとの変更)で、使わずに、その分だけ聞き直す
  const d2 = openLedger(path.join(out2, 'spec.db'));
  assert.equal(decideMarks(d2).get('REQ-0005')[0], 3);
  d2.close();
  const ask3 = JSON.parse(ok(runScript('decide-ask-mode.mjs', [out2])).stdout);
  assert.deepEqual(ask3.候補.map((c) => [c.種類, c.元.表, c.元.上流, c.元.下流]), [['聞き直し', 'req_basic_link', 'REQ-0005', 'BD-0004']]);
  assert.match(ask3.候補[0].質問の文, /承認したときの文: 「会員証をなくしたときは、再発行を受け付ける」、今の文: 「会員証をなくしたときは、再発行を受け付けること」/);
  const approvalsMid = q(out2, 'SELECT COUNT(*) AS n FROM approval')[0].n;
  answer(out2, '候補1', '承認する');
  assert.deepEqual(JSON.parse(ok(runScript('apply-answers.mjs', [out2])).stdout), { 承認した件数: 1, 却下した件数: 0, 決めなかった件数: 0, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 0 });
  const refreshed = q(out2, "SELECT l.approval_id, l.req_fp = r.fp AS a, l.bd_fp = b.fp AS b FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = 'REQ-0005'")[0];
  assert.deepEqual([refreshed.a, refreshed.b], [1, 1], '承認し直したつながりは、今の中身の指紋を持つ');
  // いちばん新しい承認を見るため、新しい順に並べる
  assert.equal(q(out2, 'SELECT kind FROM approval ORDER BY approval_id DESC LIMIT 1')[0].kind, '聞き直し承認');
  assert.equal(q(out2, 'SELECT COUNT(*) AS n FROM approval')[0].n, approvalsMid + 1, '承認は追記だけ');
  const d3 = openLedger(path.join(out2, 'spec.db'));
  assert.equal(decideMarks(d3).get('REQ-0005')[0], 1);
  d3.close();
  assert.equal(JSON.parse(ok(runScript('decide-ask-mode.mjs', [out2])).stdout).聞き方, 'なし');
  // 最終出力: 前の回の行を残して、回を追加する
  ok(runScript('write-ledger.mjs', [out2, out, '--overwrite']));
  const fin = openLedger(path.join(out, 'spec.db'));
  assert.equal(fin.prepare('SELECT COUNT(*) AS n FROM run').get().n, 2);
  assert.ok(fin.prepare("SELECT COUNT(*) AS n FROM entry_version WHERE spec_no = 'REQ-0005'").get().n >= 2, '前の回の文を残す');
  fin.close();

  // 「同じ仕様ではない」と答えたとき: 今回の記載に新しい番号を振り、前の番号は削除になる。番号は使い回さない
  const out3 = path.join(tmp, 'work3');
  // 「同じ仕様か」の問い合わせがもう 1 件出る入力を作るため、基本設計の文を、前の回と似た別の文に書き換える
  fs.writeFileSync(BD, fs.readFileSync(BD, 'utf8').replace('窓口で本人確認をしてから受け付けること', '窓口で本人確認をしてから受け付けるものとする'));
  rerun(out3, path.join(out, 'spec.db'));
  const ask4 = JSON.parse(ok(runScript('decide-ask-mode.mjs', [out3])).stdout);
  assert.deepEqual(ask4.候補.map((c) => c.種類), ['同じ仕様か']);
  answer(out3, '候補1', '却下する');
  assert.deepEqual(JSON.parse(ok(runScript('apply-answers.mjs', [out3])).stdout), { 承認した件数: 0, 却下した件数: 1, 決めなかった件数: 0, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 1 });
  // 期待の並びと比べるため、番号の順に並べる
  assert.deepEqual(q(out3, "SELECT spec_no, status FROM basic_design WHERE spec_no IN ('BD-0004', 'BD-0005') ORDER BY spec_no").map((x) => `${x.spec_no}:${x.status}`), ['BD-0004:削除', 'BD-0005:有効']);
  // 番号を振った記載には、番号でのつなぎを行い、承認したつながりの相手が消えたので ✕ になる
  const d4 = openLedger(path.join(out3, 'spec.db'));
  assert.equal(decideMarks(d4).get('REQ-0005')[0], 4);
  d4.close();

  // 聞き直しに「却下する」と答えたとき: 承認したつながりを消し、却下を残す。「今は決めない」と答えたとき: 今の回では聞き直さない
  const sc = path.join(tmp, 'sc');
  fs.mkdirSync(sc);
  const { buildMarksScenario } = await import('./ledger-fixture.mjs');
  buildMarksScenario(path.join(sc, 'spec.db')).db.close();
  deferUnanswered(sc);
  const a5 = JSON.parse(ok(runScript('decide-ask-mode.mjs', [sc])).stdout);
  assert.ok(a5.候補.length >= 2);
  const reqLink = a5.候補.find((c) => c.元.表 === 'req_basic_link').候補の番号;
  const testLink = a5.候補.find((c) => c.元.表 === 'test_link').候補の番号;
  assert.equal(a5.聞き方, 'ユーザー確認');
  for (const c of a5.候補) answer(sc, `候補${c.候補の番号}`, '今は決めない');
  answer(sc, `候補${reqLink}`, '却下する');
  answer(sc, `候補${testLink}`, '今は決めない');
  assert.deepEqual(JSON.parse(ok(runScript('apply-answers.mjs', [sc])).stdout), { 承認した件数: 0, 却下した件数: 1, 決めなかった件数: a5.候補.length - 1, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 0 });
  assert.equal(q(sc, "SELECT COUNT(*) AS n FROM req_basic_link WHERE req = 'REQ-0007' AND origin = '承認'")[0].n, 0);
  // いちばん新しい承認を見るため、新しい順に並べる
  assert.equal(q(sc, "SELECT kind FROM approval ORDER BY approval_id DESC LIMIT 1")[0].kind, '聞き直し却下');
  const last = JSON.parse(ok(runScript('decide-ask-mode.mjs', [sc])).stdout).候補;
  // 今の回では、決めなかった聞き直しも、却下した承認も、聞き直さない。つながりを却下して、上流か下流のつながりがなくなった記載(REQ-0007 と BD-0005)は、「下流なし」「上流なし」の候補として聞く
  assert.deepEqual(last.map((c) => [c.種類, c.上流の記載, c.下流の記載]), [["下流なしの案", "REQ-0007", null], ["上流なしの案", null, "BD-0005"]]);
  assert.ok(last.every((c) => c.種類 !== "聞き直し"));
  assert.equal(runScript('apply-answers.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('apply-answers.mjs', []).status, 2);
  console.log('apply-answers.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
