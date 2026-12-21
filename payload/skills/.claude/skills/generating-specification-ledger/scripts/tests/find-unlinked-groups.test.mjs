#!/usr/bin/env node
// 目的: find-unlinked-groups.mjs が、番号でつながらなかった記載を、機能 1 つの、隣り合う工程の 6 つの対ごとの案の組にまとめ、1 つの組の上流の記載を 30 件までに分け、下流の候補を 60 件までにし、人が「書かない」「上流がない」と承認した記載を除き、すべてつながっているときは組を 0 件にすることを確かめる
// 引数: なし
// 読むもの: ../find-unlinked-groups.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_READING, addRun, createLedger, featureId, fingerprint, insertSpec } from '../ledger-db.mjs';
import { findUnlinkedGroups } from '../find-unlinked-groups.mjs';
import { inputArgs, prepare, runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { buildMarksScenario, tmpDir } from './ledger-fixture.mjs';

// 形の確かめは Ajv を使うので、.tools/ に Ajv 一式がそろわないときは、理由を出して飛ばす
if (AJV_SKIP) {
  console.log(`find-unlinked-groups.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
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
  const { openLedger } = await import('../ledger-db.mjs');
  const db0 = openLedger(path.join(work, 'spec.db'));
  assert.deepEqual(db0.prepare("SELECT item_key FROM proposal_group WHERE group_no = ? AND side = 'down'").all(codeGroup.組の番号).map((x) => x.item_key), ['src/loan.ts::findBook']);
  assert.deepEqual(db0.prepare("SELECT item_key, place FROM proposal_group WHERE group_no = 1 AND side = 'up' ORDER BY rowid").all().map((x) => x.item_key), ['REQ-0003', 'REQ-0005', 'REQ-0006', 'REQ-0007']);
  db0.close();
  // 流し直すと、組を作り直す(同じ結果)
  assert.deepEqual(JSON.parse(runScript('find-unlinked-groups.mjs', [work]).stdout), out);

  // 上流が 65 件、下流の候補が 70 件のとき: 上流は 30 件ずつ、下流は 60 件ずつに分け、上流の組と下流の組のすべての組み合わせを組にして、1 件も落とさない
  const db = createLedger(path.join(tmp, 'b.db'));
  const run = addRun(db, JSON.stringify(DEFAULT_READING));
  const f = featureId(db, '予約');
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

  // すべてつながっている DB では、案の組が 0 件で、案を出す組が「なし」
  const { db: full } = buildMarksScenario(path.join(tmp, 'c.db'));
  for (const sql of ['DELETE FROM pending', 'DELETE FROM req_basic_link', 'DELETE FROM basic_detail_link', 'DELETE FROM detail_code_link', 'DELETE FROM test_link', 'DELETE FROM no_downstream', 'DELETE FROM requirement', 'DELETE FROM basic_design', 'DELETE FROM detailed_design', 'DELETE FROM code_symbol', 'DELETE FROM test_case']) full.exec(sql);
  assert.deepEqual(findUnlinkedGroups(full), { 案の組の一覧: [], 案を出す組: 'なし' });
  full.close();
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
