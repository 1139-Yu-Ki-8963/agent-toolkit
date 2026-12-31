#!/usr/bin/env node
// 目的: find-unlinked-groups.mjs が、番号でつながらなかった記載を、機能 1 つの、隣り合う工程の 6 つの対ごとの案の組にまとめ、対象外の工程の対を作らず、下流が 1 件から 4 件の上流を名指したときは案をスクリプトが作り、5 件以上のときは名指した上流とだけつなぐ案を通して、実行者の案がないときだけスクリプトが 1 件を作り、対象外の工程の記載とつながりを人に聞かず、1 つの組の上流の記載を 30 件までに分け、下流の候補を 60 件までにし、人が「書かない」「上流がない」と承認した記載を除き、記載が 0 件のときは組を 0 件にすることを確かめる
// 引数: なし
// 読むもの: ../find-unlinked-groups.mjs、../collect-proposals.mjs、../check-link-proposals.mjs、../find-unanswered-items.mjs、../decide-ask-mode.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_READING, addRun, createLedger, featureId, fingerprint, insertSpec } from '../../../共通/scripts/台帳の部品.mjs';
import { findUnlinkedGroups } from '../仕様台帳.mjs';
import { collectProposals } from '../仕様台帳.mjs';
import { groupView, loadGroup, namedFallback, namedUpstreams, verifyProposals } from '../仕様台帳.mjs';
import { findUnansweredItems } from '../仕様台帳.mjs';
import { collectCandidates } from '../仕様台帳.mjs';
import { inputArgs, prepare, runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import test from 'node:test';
import { addParsedSources, buildMarksScenario, tmpDir } from './ledger-fixture.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('find-unlinked-groups', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('find-unlinked-groups-');
try {
  // 小さい見本: 組の一覧と、組の中身
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  const r = runScript('find-unlinked-groups.mjs', [work]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.案を出す組, 'あり');
  const pairs = out.案の組の一覧.map((g) => `${g.上流の工程}>${g.下流の工程}`);
  assert.deepEqual([...new Set(pairs)], ['要件>基本設計', '基本設計>詳細設計', '詳細設計>コード', '詳細設計>単体テスト', '基本設計>結合テスト', '要件>総合テスト']);
  assert.deepEqual(out.案の組の一覧.map((g) => g.組の番号), out.案の組の一覧.map((_, i) => i + 1));
  const g1 = out.案の組の一覧[0];
  assert.deepEqual([g1.機能, g1.上流の記載の件数], ['貸出業務の要件', 4], '要件 REQ-0003、0005、0006、0007 が、基本設計につながらない');
  const codeGroup = out.案の組の一覧.find((g) => g.下流の工程 === 'コード');
  assert.equal(codeGroup.下流の記載の件数, 1, '番号のない関数 findBook は、機能を決められなくても、候補になる');
  const { openLedger } = await import('../../../共通/scripts/台帳の部品.mjs');
  const db0 = openLedger(path.join(work, 'spec.db'));
  assert.deepEqual(db0.prepare("SELECT item_key FROM proposal_group WHERE group_no = ? AND side = 'down'").all(codeGroup.組の番号).map((x) => x.item_key), ['src/loan.ts::findBook']);
  // 期待の並びと比べるため、組に入れた順に並べる
  assert.deepEqual(db0.prepare("SELECT item_key, place FROM proposal_group WHERE group_no = 1 AND side = 'up' ORDER BY rowid").all().map((x) => x.item_key), ['REQ-0003', 'REQ-0005', 'REQ-0006', 'REQ-0007']);
  db0.close();
  // 流し直すと、組を作り直す(同じ結果)
  assert.deepEqual(JSON.parse(runScript('find-unlinked-groups.mjs', [work]).stdout), out);

  // 上流が 65 件、下流の候補が 70 件のとき: 上流は 30 件ずつ、下流は 60 件ずつに分け、上流の組と下流の組のすべての組み合わせを組にして、1 件も落とさない
  const db = createLedger(path.join(tmp, 'b.db'));
  const run = addRun(db, JSON.stringify(DEFAULT_READING));
  const f = featureId(db, '予約');
  addParsedSources(db);
  for (let i = 1; i <= 65; i++) {
    const text = `予約の要件 ${i}`;
    insertSpec(db, '要件', `REQ-${String(i).padStart(4, '0')}`, { doc_no: null, feature: f, doc: 'docs/要件/01_予約.md', line: i, heading: 'h', text, fp: fingerprint(text) }, run);
  }
  for (let i = 1; i <= 70; i++) db.prepare("INSERT INTO test_case(test_key, level, file, line, name, fp, ref_raw, ref_no) VALUES(?, '総合', 'tests/e2e/予約.spec.ts', ?, ?, ?, NULL, NULL)").run(`k${i}`, i, `テスト ${i}`, `fp${i}`);
  // 人が「書かない」と承認した要件(指紋が今と同じ)は、上流に入れない。指紋が違う承認は、使わない
  const fpOf = (n) => db.prepare('SELECT fp FROM requirement WHERE spec_no = ?').get(n).fp;
  db.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval) VALUES('REQ-0001', '総合テスト', ?)").run(fpOf('REQ-0001'));
  db.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval) VALUES('REQ-0002', '総合テスト', 'ちがう')").run();
  db.prepare("INSERT INTO no_upstream(no, layer, fp_at_approval) VALUES('k1', '総合テスト', 'fp1')").run();
  const big = findUnlinkedGroups(db);
  const e2e = big.案の組の一覧.filter((g) => g.下流の工程 === '総合テスト');
  assert.deepEqual(e2e.map((g) => g.上流の記載の件数), [30, 30, 30, 30, 4, 4], '65 件から承認済みの 1 件を除いた 64 件を、30、30、4 件に分ける');
  assert.deepEqual(e2e.map((g) => g.下流の記載の件数), [60, 9, 60, 9, 60, 9], '承認済みの k1 を除いた 69 件を、60 件と 9 件に分ける');
  const downKeys = new Set(db.prepare("SELECT item_key FROM proposal_group WHERE down_layer = '総合テスト' AND side = 'down'").all().map((x) => x.item_key));
  assert.equal(downKeys.size, 69, '上流につながらない下流の記載は、1 件も落とさずに、組に入る');
  assert.ok(!db.prepare("SELECT 1 FROM proposal_group WHERE item_key = 'REQ-0001' AND down_layer = '総合テスト'").get());
  assert.ok(!db.prepare("SELECT 1 FROM proposal_group WHERE item_key = 'k1'").get());
  assert.ok(db.prepare("SELECT 1 FROM proposal_group WHERE item_key = 'REQ-0002'").get());
  db.close();

  // 記載が 0 件の DB では、案の組が 0 件で、案を出す組が「なし」
  const { db: full } = buildMarksScenario(path.join(tmp, 'c.db'));
  for (const sql of ['DELETE FROM pending', 'DELETE FROM req_basic_link', 'DELETE FROM basic_detail_link', 'DELETE FROM detail_code_link', 'DELETE FROM test_link', 'DELETE FROM no_downstream', 'DELETE FROM requirement', 'DELETE FROM basic_design', 'DELETE FROM detailed_design', 'DELETE FROM code_symbol', 'DELETE FROM test_case']) full.exec(sql);
  assert.deepEqual(findUnlinkedGroups(full), { 案の組の一覧: [], 案を出す組: 'なし' });
  full.close();
  // 下流の文が識別子で名指した上流とだけつなぐ。番号が重なる文書の番号(P-02 が 2 件)と、別の番号の単体テストがある上流も含める
  const n = createLedger(path.join(tmp, 'n.db'));
  const nrun = addRun(n, JSON.stringify(DEFAULT_READING));
  addParsedSources(n);
  const dd = (no, docNo, doc, text) => insertSpec(n, '詳細設計', no, { doc_no: docNo, feature: null, doc, line: 3, heading: 'h', text, fp: fingerprint(text) }, nrun);
  dd('DD-00001', 'P-01', 'docs/詳細設計/返却.md', 'P-01 返却日の入力欄にカレンダーを開く');
  dd('DD-00002', 'P-02', 'docs/詳細設計/返却.md', 'P-02 返却ボタンで返却日を確かめる');
  const utest = (key, name, ref) => n.prepare("INSERT INTO test_case(test_key, level, file, line, name, fp, ref_raw, ref_no) VALUES(?, '単体', 'tests/unit/r.test.ts', 1, ?, ?, ?, ?)").run(key, name, key, ref, ref);
  utest('t1', '返却日が未来日ならエラー(P-02 の手順 1)', null);
  utest('t0', 'P-02 の既存のテスト', 'DD-00002');
  const groupsOf = () => findUnlinkedGroups(n).案の組の一覧.filter((g) => g.下流の工程 === '単体テスト').map((g) => loadGroup(n, g.組の番号)).filter((g) => g.名指し.has('t1'));
  const [g2] = groupsOf();
  assert.deepEqual(g2.名指し.get('t1'), { ups: ['DD-00002'], ids: ['P-02'], idOf: { 'DD-00002': 'P-02' } });
  // 名指した上流が 1 件から 4 件の下流は、案をスクリプトが作り、実行者が読む組の記載に入らない
  assert.deepEqual(g2.名指しの案.map((p) => [p.up.key, p.down.key, p.id]), [['DD-00002', 't1', 'P-02']]);
  assert.ok(!groupView(g2.組の番号, g2).下流の記載.some((d) => d.番号 === 't1'));
  assert.ok(g2.up.some((u) => u.key === 'DD-00002'), '名指した上流は、番号でつながったテストがあっても、組に入る');
  // 番号の後ろに「-1」や「-手順1」が続くテストの名前も、名指しになる
  for (const name of ['P-02-1 未来日はエラー', 'P-02-手順1']) assert.deepEqual(namedUpstreams(n, '詳細設計', '単体テスト', [{ key: 'x', text: name }]).get('x')?.ups, ['DD-00002'], name);
  // 同じ文書の番号が 2 件あるときは、その 2 件だけが名指しになる
  dd('DD-00003', 'P-02', 'docs/詳細設計/予約.md', 'P-02 予約を取り消す');
  assert.deepEqual(groupsOf()[0].名指し.get('t1').ups, ['DD-00002', 'DD-00003']);
  // 名指しの案は、実行者の案の JSON がなくても、2 件とも問い合わせ中になる
  assert.deepEqual(collectProposals(n, path.join(tmp, 'なし')), { つながりの案: 2 });
  // 期待の並びと比べるため、上流の番号の順に並べる
  assert.deepEqual(n.prepare('SELECT up_no, down_no, question FROM pending ORDER BY up_no').all().map((x) => [x.up_no, x.down_no, x.question.includes('根拠の語: P-02')]), [['DD-00002', 't1', true], ['DD-00003', 't1', true]]);
  n.prepare('DELETE FROM pending').run();
  // 同じ文書の番号が 5 件以上あるときは、実行者が、名指した上流だけから 1 件以上を選ぶ
  for (const k of [4, 5, 6]) dd(`DD-0000${k}`, 'P-02', 'docs/詳細設計/予約.md', `P-02 予約の手順 ${k}`);
  const g5 = groupsOf().find((g) => g.up.some((u) => u.key === 'DD-00002'));
  assert.equal(g5.名指しの案.length, 0);
  assert.ok(groupView(g5.組の番号, g5).下流の記載.some((d) => d.番号 === 't1'));
  const link = (up) => ({ 上流の番号: up, 下流の番号: 't1', 上流の根拠のファイル: 'docs/詳細設計/返却.md', 上流の根拠の行: 3, 上流の根拠の引用: '返却日', 下流の根拠のファイル: 'tests/unit/r.test.ts', 下流の根拠の行: 1, 下流の根拠の引用: '返却日' });
  const proposal = (ups) => ({ 組の番号: g5.組の番号, つながりの案: ups.map(link), 決まらない問い: [] });
  assert.deepEqual(verifyProposals(proposal(['DD-00002']), g5), []);
  // 名指した上流の残りの番号が見本で変わっても合うようにするため、先頭の番号のあとを .* とする
  assert.match(verifyProposals(proposal(['DD-00001']), g5).join('、'), /名指した上流\(DD-00002、.*\)とだけつなぐ/);
  // 実行者の案がない名指しの下流は、識別子を文に持つ、組の記載で先に並ぶ 1 件との案を、スクリプトが作る。実行者の案があるときは作らない
  assert.deepEqual(verifyProposals(proposal([]), g5), []);
  assert.deepEqual(namedFallback(proposal([]), g5).map((p) => [p.up.key, p.down.key, p.id]), [[g5.up.find((u) => u.text.includes('P-02')).key, 't1', 'P-02']]);
  assert.deepEqual(namedFallback(proposal(['DD-00003']), g5), []);
  n.prepare("DELETE FROM detailed_design WHERE spec_no IN ('DD-00004', 'DD-00005', 'DD-00006')").run();
  // 対象外の工程の対は、案の組を作らず、人にも聞かない
  n.prepare("DELETE FROM source_file WHERE layer = '単体テスト'").run();
  assert.deepEqual(findUnlinkedGroups(n).案の組の一覧.filter((g) => g.下流の工程 === '単体テスト'), []);
  assert.deepEqual(findUnansweredItems(n).filter((x) => x.down === '単体テスト'), []);
  n.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('下流なしの案', '単体テスト', NULL, 'DD-00001', NULL, 'q', '{}')").run();
  assert.deepEqual(collectCandidates(n), []);
  // 承認したときと中身が違うつながりも、対象外の工程のものは聞き直さない
  const aid = Number(n.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES('つながり', '鈴木', '2026-12-01', '承認する', 'h', 'test_link')").run().lastInsertRowid);
  n.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES('DD-00002', '単体', 't0', 'old', 'old', '承認', ?)").run(aid);
  assert.deepEqual(collectCandidates(n), []);
  // 工程が対象に戻ったときだけ聞き直すことを確かめるため、単体テストの行だけを書き、ほかの行の書き込みを捨てる代わりの DB を渡す
  addParsedSources({ prepare: (sql) => ({ run: (p, l) => { if (l === '単体テスト') n.prepare(sql).run(p, l); } }) });
  assert.deepEqual(collectCandidates(n).map((c) => c.種類), ['下流なしの案', '聞き直し'], '工程があれば、聞き直す');
  n.close();
  // step 5-2 は、案の組ごとに、実行者が読む組の記載のファイルを書く
  const root2 = path.join(tmp, 'p2');
  const work2 = path.join(tmp, 'w2');
  prepare(root2, work2);
  const ran = runScript('find-unlinked-groups.mjs', [work2]);
  assert.equal(ran.status, 0, ran.stderr);
  for (const g of JSON.parse(ran.stdout).案の組の一覧) {
    const view = JSON.parse(fs.readFileSync(path.join(work2, '組の記載', String(g.組の番号), '組の記載.json'), 'utf8'));
    assert.equal(view.組の番号, g.組の番号);
    assert.equal(view.上流の記載.length, g.上流の記載の件数);
  }
  assert.ok(!fs.existsSync(path.join(work2, '組の記載', '1', 'docs')), '3 つのフォルダを付けないときは、場所のファイルを写さない');
  // 3 つのフォルダを付けると、組の記載の場所のファイルを、組のフォルダの下の同じパスに写す
  const copied = runScript('find-unlinked-groups.mjs', [work2, ...inputArgs(root2)]);
  assert.equal(copied.status, 0, copied.stderr);
  const view1 = JSON.parse(fs.readFileSync(path.join(work2, '組の記載', '1', '組の記載.json'), 'utf8'));
  for (const it of [...view1.上流の記載, ...view1.下流の記載]) {
    // 写しのファイルと比べるために、欄「場所」から行の番号を除いたパスを取り出す
    const rel = /^(.*) [0-9]+ 行$/.exec(it.場所)[1];
    assert.equal(fs.readFileSync(path.join(work2, '組の記載', '1', rel), 'utf8'), fs.readFileSync(path.join(root2, rel), 'utf8'), `${rel} の写しが元と同じ`);
  }
  assert.equal(runScript('find-unlinked-groups.mjs', [work2, '--docs', path.join(root2, 'docs')]).status, 2, '3 つのうち一部だけのときは 2');
  assert.equal(runScript('find-unlinked-groups.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('find-unlinked-groups.mjs', []).status, 2);
  console.log('find-unlinked-groups.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
