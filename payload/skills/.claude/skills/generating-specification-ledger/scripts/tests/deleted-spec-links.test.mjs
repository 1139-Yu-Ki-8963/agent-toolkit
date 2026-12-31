#!/usr/bin/env node
// 目的: 前の回の要件の 1 行を文書から消すと、その仕様の状態が「削除」になり、同じ処理の中で、その仕様を端に持つつながり(番号でつないだものと、人が承認したもの)の列 state が「端の仕様を削除」になり、行と承認の記録が残ることを確かめる。疎通の印と仕様管理票は、列 state が「有効」のつながりだけを使い、消えた仕様の端を持つつながりを疎通に数えないことも確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、./pipeline-helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { decideMarks } from '../../../共通/scripts/台帳の部品.mjs';
import { answerAll, inputArgs, prepare, runScript } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('deleted-spec-links の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('deleted-spec-links-');
const must = (r, what) => { assert.equal(r.status, 0, `${what}: ${r.stdout}${r.stderr}`); return r; };
try {
  const root = path.join(tmp, 'p');
  const run1 = path.join(tmp, 'run1');
  prepare(root, run1, 'link');
  // 前の回: 要件 REQ-0001(R-01)につながる基本設計 BD-0001 の番号でのつなぎを、人が承認したつながりにする
  {
    const d = openLedger(path.join(run1, 'spec.db'));
    const id = Number(d.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES('つながり', 'テストの承認者', '2026-01-01', '承認する', 'h', 'REQ-0001 BD-0001')").run().lastInsertRowid);
    assert.equal(d.prepare("UPDATE req_basic_link SET origin = '承認', approval_id = ? WHERE req = 'REQ-0001' AND bd = 'BD-0001'").run(id).changes, 1);
    d.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) SELECT 'REQ-0001', spec_no, '', fp, '番号', NULL FROM basic_design WHERE spec_no = 'BD-0002'").run();
    d.close();
  }
  answerAll(run1);
  const out = path.join(tmp, '仕様管理');
  must(runScript('write-ledger.mjs', [run1, out]), '前の回の書き出し');
  const before = (() => { const d = openLedger(path.join(out, 'spec.db')); const r = d.prepare("SELECT COUNT(*) AS n FROM req_basic_link WHERE req = 'REQ-0001'").get().n; d.close(); return r; })();
  assert.equal(before, 2, '前の回は、REQ-0001 の基本設計へのつながりを 2 行持つ(承認 1、番号 1)');

  // 要件 REQ-0001 が削除になる 2 回目の入力を作るため、要件の 1 行(R-01)を文書から消す
  const REQ = path.join(root, 'docs', '要件', '貸出業務.md');
  const text = fs.readFileSync(REQ, 'utf8');
  assert.ok(text.includes('| R-01 |'));
  fs.writeFileSync(REQ, text.split('\n').filter((l) => !l.includes('| R-01 |')).join('\n'));
  const run2 = path.join(tmp, 'run2');
  for (const [name, args] of [['parse-sources.mjs', [run2, ...inputArgs(root), '--prev', path.join(out, 'spec.db')]], ['assign-spec-numbers.mjs', [run2]], ['link-by-number.mjs', [run2]]]) must(runScript(name, args), name);
  const d2 = openLedger(path.join(run2, 'spec.db'));
  assert.equal(d2.prepare("SELECT status FROM requirement WHERE spec_no = 'REQ-0001'").get().status, '削除', '消えた仕様は、状態が削除になる');
  // その仕様を端に持つつながりは、行を消さずに、state が「端の仕様を削除」になる(番号のつながりも、承認したつながりも)
  // 期待の並びと比べるため、つながりの出どころの順に並べる
  const rows = d2.prepare("SELECT bd, origin, state, approval_id FROM req_basic_link WHERE req = 'REQ-0001' ORDER BY origin").all();
  assert.deepEqual(rows.map((r) => `${r.origin}:${r.state}`), ['承認:端の仕様を削除', '番号:端の仕様を削除']);
  assert.ok(rows.find((r) => r.origin === '承認').approval_id > 0, '承認の履歴を残す');
  assert.equal(d2.prepare("SELECT COUNT(*) AS n FROM approval WHERE kind = 'つながり'").get().n, 1, '承認の記録は消えない');
  // 消えていない仕様のつながりは、有効のまま
  assert.ok(d2.prepare("SELECT COUNT(*) AS n FROM req_basic_link WHERE req <> 'REQ-0001' AND state = '有効'").get().n >= 1);
  // 疎通の印は、有効なつながりだけを使う: 消えた要件は、どの列も抜け(重さ 4)で、BD-0001 の側の有効な道には数えない
  assert.deepEqual(decideMarks(d2).get('REQ-0001'), [4, 4, 4, 4, 4, 4]);
  d2.close();
  answerAll(run2);
  must(runScript('write-ledger.mjs', [run2, path.join(tmp, 'out2')]), '消したあとの書き出し');
  // 仕様管理票.html に埋め込んだ JSON から、消えた要件の行の印を取り出す
  const html = fs.readFileSync(path.join(tmp, 'out2', '仕様管理票.html'), 'utf8');
  const data = JSON.parse(/<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(data.rows.find((r) => r[0] === 'REQ-0001')[4], [4, 4, 4, 4, 4, 4], '仕様管理票でも、消えた要件のつながりを疎通に数えない');
  const fin = openLedger(path.join(tmp, 'out2', 'spec.db'));
  assert.equal(fin.prepare("SELECT COUNT(*) AS n FROM req_basic_link WHERE state = '端の仕様を削除'").get().n, 2, '書き出した spec.db にも、行が残る');
  fin.close();
  console.log('deleted-spec-links.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
