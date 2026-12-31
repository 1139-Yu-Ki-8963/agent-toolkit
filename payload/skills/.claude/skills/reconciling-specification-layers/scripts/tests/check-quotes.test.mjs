#!/usr/bin/env node
// 目的: write-results.mjs --verify の引用の確かめが、続きの行がある箇条書き、空白のない表、関数のずれ、消えた関数と要件で合格し、行がずれた引用で外れることと、前の版の関数のずれの記録が同じ指摘として続くことを確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、./pipeline-helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readRunRecord } from '../仕様台帳の検査.mjs';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { approveLink, buildBaseline, inputArgs, reconcile, runScript, writeCleanProject } from './pipeline-helper.mjs';
import { tmpDir, writeLoanSample } from './ledger-fixture.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const edit = (root, rel, from, to) => {
  const f = path.join(root, rel);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes(from), `${rel} に ${from} がある`);
  // 今の文書やコードを前の回と違う中身にするために、文の 1 か所だけを置き換える
  fs.writeFileSync(f, t.replace(from, to));
};
const setup = (tmp, name) => {
  const root = path.join(tmp, name);
  writeCleanProject(root);
  fs.appendFileSync(path.join(root, 'docs/要件/a.md'), '\n|R-02|会員は本を返せる|\n\n- 会員は延長を頼める\n  ただし 1 回だけとする\n');
  const spec = path.join(tmp, `${name}-spec`);
  const db = buildBaseline(root, spec);
  assert.equal(approveLink(db, 'detail_code_link', 'DD-00001'), 1);
  return { root, spec, db };
};
const ok = (out) => assert.equal(out['write-results.mjs --verify']?.status, 0, Object.values(out).map((r) => r.stderr).join(''));
const sarif = (spec) => JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8')).runs[0].results;

test('指摘の引用の確かめ', { skip: AJV_SKIP }, () => {
  const tmp = tmpDir('check-quotes-');
  try {
    const a = setup(tmp, 'a');
    edit(a.root, 'src/a.ts', 'return card;', 'return card.trim();');
    const first = reconcile(a.root, a.spec);
    ok(first);
    const drift = sarif(a.spec).find((r) => r.ruleId === 'spec-drift');
    assert.equal(drift.locations[0].physicalLocation.region.snippet.text, 'lookup');
    // 前の版が書いた記録の形(欄の名前 fp と fpTarget、指紋。引用に工程の名前、16 桁の指紋。表 finding_record がなく、指摘の記録を run の JSON に持つ)にしても、同じ指摘として続く
    const db = openLedger(a.db);
    // いちばん新しい回(検査した回)の行を取るために、回の番号の大きい順に並べて 1 行目を選ぶ
    const row = db.prepare('SELECT run_id, reading_config FROM run ORDER BY run_id DESC LIMIT 1').get();
    const j = JSON.parse(row.reading_config);
    j.検査の結果 = { ...j.検査の結果, 指紋: j.検査の結果['fileQuoteTarget/v1'] };
    delete j.検査の結果['fileQuoteTarget/v1'];
    j.指摘の記録 = readRunRecord(db, row.run_id).指摘の記録;
    db.exec('DROP TABLE finding_record');
    for (const x of j.指摘の記録) {
      x.fpTarget = x['fileQuoteTarget/v1'];
      delete x['fileQuoteTarget/v1'];
      delete x['fileQuote/v1'];
      if (x.rule === 'spec-drift') x.quote = `関数 ${x.quote}`;
      x.fp = '0123456789abcdef';
    }
    db.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(JSON.stringify(j), row.run_id);
    db.close();
    const gone = path.join(path.dirname(a.spec), '消えたとき');
    fs.cpSync(a.spec, gone, { recursive: true });
    ok(reconcile(a.root, a.spec));
    assert.deepEqual(sarif(a.spec).filter((r) => r.ruleId === 'spec-drift').map((r) => r.baselineState), ['unchanged']);
    // 前の版の記録にあり、今の回で消えた指摘は、今の作り方の指紋と、工程の名前を外した引用を持つ absent になる
    edit(a.root, 'src/a.ts', 'return card.trim();', 'return card;');
    ok(reconcile(a.root, gone));
    const old = sarif(gone).filter((r) => r.ruleId === 'spec-drift');
    assert.deepEqual(old.map((r) => [r.baselineState, r.locations[0].physicalLocation.region.snippet.text, r.partialFingerprints['fileQuote/v1']]), [['absent', 'lookup', drift.partialFingerprints['fileQuote/v1']]]);
    edit(a.root, 'src/a.ts', 'return card;', 'return card.trim();');
    // SARIF の引用を書き換えると、引用の確かめが外れる
    {
      const f = path.join(a.spec, '検査の指摘.sarif.json');
      const original = fs.readFileSync(f, 'utf8');
      const j2 = JSON.parse(original);
      j2.runs[0].results.find((r) => r.ruleId === 'spec-drift').locations[0].physicalLocation.region.snippet.text = 'ない関数';
      fs.writeFileSync(f, JSON.stringify(j2, null, 2));
      const bad = runScript('write-results.mjs', ['--verify', a.spec, ...inputArgs(a.root)]);
      assert.equal(bad.status, 1);
      assert.ok(bad.stderr.includes('行に引用がない'), bad.stderr);
      fs.writeFileSync(f, original);
    }
    // 読み直したあとに行がずれたファイルは、引用が外れる
    fs.writeFileSync(path.join(a.root, 'docs/要件/a.md'), `足した行\n${fs.readFileSync(path.join(a.root, 'docs/要件/a.md'), 'utf8')}`);
    const shifted = runScript('write-results.mjs', ['--verify', a.spec, ...inputArgs(a.root)]);
    assert.equal(shifted.status, 1);
    assert.ok(shifted.stderr.includes('行に引用がない'), shifted.stderr);

    const b = setup(tmp, 'b');
    fs.writeFileSync(path.join(b.root, 'src/a.ts'), '// 中身を消した\n');
    edit(b.root, 'docs/要件/a.md', '| R-01 | 会員は本を借りられる |\n', '');
    ok(reconcile(b.root, b.spec));

    // 同じ上流の仕様に「つながりの案」の問い合わせが 2 件残っていても、番号が重ならず、変えない入力では unchanged のまま続く
    const c = setup(tmp, 'c');
    const cdb = openLedger(c.db);
    for (const down of ['BD-0001', 'BD-0009']) cdb.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('つながりの案', '基本設計', 'REQ-0001', 'REQ-0001', ?, ?, NULL)").run(down, `${down} につなぐか`);
    cdb.close();
    const askedNos = [];
    for (let i = 0; i < 3; i++) {
      ok(reconcile(c.root, c.spec));
      const pend = sarif(c.spec).filter((r) => r.ruleId === 'spec-pending');
      assert.equal(pend.length, 2);
      assert.equal(new Set(pend.map((r) => r.properties.番号)).size, 2, '番号は重ならない');
      if (i > 0) assert.ok(pend.every((r) => r.baselineState === 'unchanged'), '変えない入力では unchanged');
      askedNos.push(pend.map((r) => r.properties.番号).join());
    }
    assert.equal(new Set(askedNos).size, 1, '番号を引き継ぐ');

    // 抜けのある要件が「同じ仕様か」の問い合わせ中になっても、今のファイルにない前の回の文を、引用の外れにしない
    const d = { root: path.join(tmp, 'd'), spec: path.join(tmp, 'd-spec') };
    writeLoanSample(d.root);
    buildBaseline(d.root, d.spec);
    edit(d.root, 'docs/要件/貸出業務.md', '会員証をなくしたときは、再発行を受け付ける', '紛失の届けが出たら新しいカードを渡す');
    for (let i = 0; i < 2; i++) ok(reconcile(d.root, d.spec));
    assert.ok(sarif(d.spec).some((r) => r.ruleId === 'spec-pending') && sarif(d.spec).some((r) => r.ruleId === 'spec-gap'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
