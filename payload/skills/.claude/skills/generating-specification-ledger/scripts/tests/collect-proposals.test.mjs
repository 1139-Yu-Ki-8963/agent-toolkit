#!/usr/bin/env node
// 目的: collect-proposals.mjs が、つながりの案の JSON を、承認前の案として pending の表にだけ書き(つながりの表と承認の表には書かず)、形が外れる案と組にない番号で止まり、人が前に却下した案を書かないことを確かめる
// 引数: なし
// 読むもの: ../collect-proposals.mjs と、見本の準備と結果の確かめに使う ../find-unlinked-groups.mjs、../check-link-proposals.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contentHash, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { prepare, runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import test from 'node:test';
import { put, tmpDir } from './ledger-fixture.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('collect-proposals', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('collect-proposals-');
try {
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  assert.equal(runScript('find-unlinked-groups.mjs', [work]).status, 0);
  const show = (n) => JSON.parse(runScript('check-link-proposals.mjs', [work, '--show', String(n)]).stdout);
  const nOf = (down) => [1, 2, 3, 4, 5, 6, 7, 8].find((n) => show(n).下流の工程 === down);
  const counts = () => {
    const d = openLedger(path.join(work, 'spec.db'));
    const n = [d.prepare('SELECT COUNT(*) AS n FROM req_basic_link').get().n, d.prepare('SELECT COUNT(*) AS n FROM basic_detail_link').get().n, d.prepare('SELECT COUNT(*) AS n FROM detail_code_link').get().n, d.prepare('SELECT COUNT(*) AS n FROM test_link').get().n, d.prepare('SELECT COUNT(*) AS n FROM no_downstream').get().n, d.prepare('SELECT COUNT(*) AS n FROM no_upstream').get().n, d.prepare('SELECT COUNT(*) AS n FROM approval').get().n];
    d.close();
    return n;
  };
  const before = counts();
  const cNo = nOf('コード');
  // 組 1(要件と基本設計)の下流の候補は、番号のない基本設計 BD-0004。組 2(基本設計と詳細設計)の上流は BD-0004
  assert.deepEqual(show(1).下流の記載.map((x) => x.番号), ['BD-0004']);
  // 根拠のファイルと行は、番号が指す組の記載の欄「場所」と同じ値にする
  const ev = (n, no) => { const it = [...show(n).上流の記載, ...show(n).下流の記載].find((x) => x.番号 === no); const m = /^(.*) ([0-9]+) 行$/.exec(it.場所); return { file: m[1], line: Number(m[2]) }; };
  const up1 = ev(1, 'REQ-0005'); const down1 = ev(1, 'BD-0004');
  const file1 = { 組の番号: 1, つながりの案: [{ 上流の番号: 'REQ-0005', 下流の番号: 'BD-0004', 上流の根拠のファイル: up1.file, 上流の根拠の行: up1.line, 上流の根拠の引用: '再発行', 下流の根拠のファイル: down1.file, 下流の根拠の行: down1.line, 下流の根拠の引用: '再発行' }], 決まらない問い: [] };
  const file2 = { 組の番号: 2, つながりの案: [], 決まらない問い: [] };
  const fileC = { 組の番号: cNo, つながりの案: [], 決まらない問い: [] };
  put(work, 'つながりの案/1.json', JSON.stringify({ ...file1, つながりの案: [{ ...file1.つながりの案[0], 上流の根拠の行: up1.line + 1 }] }));
  const bad = runScript('collect-proposals.mjs', [work]);
  assert.equal(bad.status, 1, '根拠の行が組の記載の場所と違う案では止まる');
  // 場所の違いが、標準エラーのどこかでなく、理由の行に出ることを確かめるため、理由の語から .* でつなぐ
  assert.match(bad.stderr, /理由: .*組の記載の場所/);
  assert.match(bad.stderr, /ユーザーが次にすること: /);
  put(work, 'つながりの案/1.json', JSON.stringify(file1));
  put(work, 'つながりの案/2.json', JSON.stringify(file2));
  put(work, `つながりの案/${cNo}.json`, JSON.stringify(fileC));
  const ok = runScript('collect-proposals.mjs', [work]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), { つながりの案: 1 });
  // 受入条件 5: 承認前の案は、つながりの表にも、承認の表にも入らない
  assert.deepEqual(counts(), before);
  const db = openLedger(path.join(work, 'spec.db'));
  // 期待の並びと比べるため、書いた順に並べる
  const rows = db.prepare('SELECT kind, col, req, up_no, down_no FROM pending ORDER BY pending_id').all().map((x) => `${x.kind}|${x.col}|${x.req}|${x.up_no}|${x.down_no}`);
  assert.deepEqual(rows, [
    'つながりの案|基本設計|REQ-0005|REQ-0005|BD-0004',
  ]);
  // 期待の並びと比べるため、書いた順に並べる
  const q = db.prepare('SELECT question, detail FROM pending ORDER BY pending_id').all();
  assert.match(q[0].question, /根拠の語: 再発行/);
  assert.equal(JSON.parse(q[0].detail).上流の工程, '要件');
  // 人が前に却下した案(同じ指紋の却下の記録)は、書かない
  const FP_SQL = { requirement: 'SELECT fp FROM requirement WHERE spec_no = ?', basic_design: 'SELECT fp FROM basic_design WHERE spec_no = ?' };
  const fp = (t, k) => db.prepare(FP_SQL[t]).get(k).fp;
  db.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash) VALUES('つながり却下', 'x', '2026-12-01', '却下', ?)").run(contentHash('つながり', 'REQ-0005', fp('requirement', 'REQ-0005'), 'BD-0004', fp('basic_design', 'BD-0004')));
  db.prepare('DELETE FROM pending').run();
  db.close();
  assert.deepEqual(JSON.parse(runScript('collect-proposals.mjs', [work]).stdout), { つながりの案: 0 });
  // 組の一覧にない組の番号の JSON と、読めない JSON では、止まる
  put(work, 'つながりの案/99.json', '{}');
  assert.equal(runScript('collect-proposals.mjs', [work]).status, 1);
  fs.rmSync(path.join(work, 'つながりの案', '99.json'));
  fs.writeFileSync(path.join(work, 'つながりの案', '1.json'), '{ ');
  assert.equal(runScript('collect-proposals.mjs', [work]).status, 1);
  // 案のフォルダがないときは、0 件
  fs.rmSync(path.join(work, 'つながりの案'), { recursive: true });
  assert.deepEqual(JSON.parse(runScript('collect-proposals.mjs', [work]).stdout), { つながりの案: 0 });
  assert.equal(runScript('collect-proposals.mjs', []).status, 2);
  console.log('collect-proposals.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
