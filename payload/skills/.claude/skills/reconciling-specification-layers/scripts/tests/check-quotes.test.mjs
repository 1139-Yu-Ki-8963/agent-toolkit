#!/usr/bin/env node
// 目的: check-outputs.mjs の引用の確かめが、続きの行がある箇条書き、空白のない表、関数のずれ、消えた関数と要件で合格し、行がずれた引用で外れることと、前の版の関数のずれの記録が同じ指摘として続くことを確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、./pipeline-helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { openLedger } from '../ledger-db.mjs';
import { approveLink, buildBaseline, inputArgs, reconcile, runScript, writeCleanProject } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const edit = (root, rel, from, to) => {
  const f = path.join(root, rel);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(t.includes(from), `${rel} に ${from} がある`);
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
const ok = (out) => assert.equal(out['check-outputs.mjs']?.status, 0, Object.values(out).map((r) => r.stderr).join(''));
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
    // 前の版が書いた記録の形(引用に工程の名前、16 桁の指紋)にしても、同じ指摘として続く
    const db = openLedger(a.db);
    const row = db.prepare('SELECT run_id, reading_config FROM run ORDER BY run_id DESC LIMIT 1').get();
    const j = JSON.parse(row.reading_config);
    for (const x of j.指摘の記録) {
      if (x.rule === 'spec-drift') x.quote = `関数 ${x.quote}`;
      x.fp = '0123456789abcdef';
    }
    db.prepare('UPDATE run SET reading_config = ? WHERE run_id = ?').run(JSON.stringify(j), row.run_id);
    db.close();
    ok(reconcile(a.root, a.spec));
    assert.deepEqual(sarif(a.spec).filter((r) => r.ruleId === 'spec-drift').map((r) => r.baselineState), ['unchanged']);
    // SARIF の引用を書き換えると、引用の確かめが外れる
    {
      const f = path.join(a.spec, '検査の指摘.sarif.json');
      const original = fs.readFileSync(f, 'utf8');
      const j2 = JSON.parse(original);
      j2.runs[0].results.find((r) => r.ruleId === 'spec-drift').locations[0].physicalLocation.region.snippet.text = 'ない関数';
      fs.writeFileSync(f, JSON.stringify(j2, null, 2));
      const bad = runScript('check-outputs.mjs', [a.spec, ...inputArgs(a.root)]);
      assert.equal(bad.status, 1);
      assert.match(bad.stderr, /行に引用がない/);
      fs.writeFileSync(f, original);
    }
    // 読み直したあとに行がずれたファイルは、引用が外れる
    fs.writeFileSync(path.join(a.root, 'docs/要件/a.md'), `足した行\n${fs.readFileSync(path.join(a.root, 'docs/要件/a.md'), 'utf8')}`);
    const shifted = runScript('check-outputs.mjs', [a.spec, ...inputArgs(a.root)]);
    assert.equal(shifted.status, 1);
    assert.match(shifted.stderr, /行に引用がない/);

    const b = setup(tmp, 'b');
    fs.writeFileSync(path.join(b.root, 'src/a.ts'), '// 中身を消した\n');
    edit(b.root, 'docs/要件/a.md', '| R-01 | 会員は本を借りられる |\n', '');
    ok(reconcile(b.root, b.spec));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
