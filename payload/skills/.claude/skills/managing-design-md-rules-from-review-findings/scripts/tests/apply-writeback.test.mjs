#!/usr/bin/env node
// 目的: apply-writeback.mjs が、承認が今の内容のハッシュと合う案だけを決定の記録と書き戻しの記録に書き、古い承認と未回答の案を書かず、2 回流しても記録を重ねないかを確かめる
// 引数: なし
// 読むもの: なし(見本を make-sample.mjs で作って使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { apply, applyPlansToRecord } from '../common.mjs';
import { build } from '../make-sample.mjs';
import { readJson, writeJson } from '../common.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'apply-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('applyPlansToRecord は、同じ見出しの規則を置き換え、新しい規則を足し、番号の最大を上げる', () => {
  const rule = (n, text) => ({ 頭の語: 'Colors', 番号: n, 見出し: `Colors-0${n}`, 規則の文: text });
  const record = { 規則: [rule(1, '前')], 消す規則: [], 規則の番号の最大: { Colors: 1 } };
  const next = applyPlansToRecord(record, [{ 種類: '規則の強化', 決定の記録に書く規則: rule(1, '後') }, { 種類: '規則の追加', 決定の記録に書く規則: rule(3, '新') }]);
  assert.deepEqual(next.規則.map((r) => r.規則の文), ['後', '新']);
  assert.equal(next.規則の番号の最大.Colors, 3);
  assert.equal(record.規則[0].規則の文, '前');
});

test('承認した案だけが決定の記録と書き戻しの記録に書かれ、2 回流しても記録は 2 倍にならない', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 's1');
  build(out, 1);
  const project = path.join(out, 'project');
  const rec = path.join(project, 'ui-review-writeback');
  const record = readJson(path.join(project, 'DESIGN.mdの決定の記録.json'));
  assert.deepEqual(record.規則.map((r) => r.見出し).sort(), ['Accessibility-01', 'Colors-01']);
  assert.equal(record.規則の番号の最大.Accessibility, 1);
  assert.equal(record.規則.find((r) => r.見出し === 'Colors-01').番号の由来, '既にある規則 Colors-01');
  const log = readJson(path.join(rec, '書き戻しの記録.json')).記録;
  assert.deepEqual(log.map((r) => [r.番号, r.単位, r.種類]), [['W001', 'color-contrast', '書き戻した'], ['W002', 'Colors-01', '書き戻した']]);
  apply(project, rec, path.join(rec, '結果-1', '書き戻しの案.json'), '2026-12-20');
  assert.equal(readJson(path.join(rec, '書き戻しの記録.json')).記録.length, 2);
});

test('案の内容が承認のあとに変わったときは、その案を書かずに聞き直しに入れる', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 's2');
  build(out, 1);
  const project = path.join(out, 'project');
  const rec = path.join(project, 'ui-review-writeback');
  const planPath = path.join(rec, '結果-1', '書き戻しの案.json');
  const plan = readJson(planPath);
  plan.案[0].内容のハッシュ = 'f'.repeat(64);
  writeJson(planPath, plan);
  const before = fs.readFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), 'utf8');
  const text = apply(project, rec, planPath, '2026-12-20');
  assert.match(text, /承認が古いので聞き直す案: P001/);
  assert.equal(fs.readFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), 'utf8'), before);
});

test('承認がない案は未回答になり、決定の記録を書き換えない', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 's3');
  build(out, 1);
  const project = path.join(out, 'project');
  const rec = path.join(project, 'ui-review-writeback');
  const recordPath = path.join(project, 'DESIGN.mdの決定の記録.json');
  writeJson(recordPath, { ...readJson(recordPath), 規則: [], 規則の番号の最大: { ...readJson(recordPath).規則の番号の最大, Accessibility: 0 } });
  const before = fs.readFileSync(recordPath, 'utf8');
  writeJson(path.join(rec, '承認の記録.json'), { 承認: [] });
  const text = apply(project, rec, path.join(rec, '結果-1', '書き戻しの案.json'), '2026-12-20');
  assert.match(text, /未回答の案: P001.*P002/);
  assert.equal(fs.readFileSync(recordPath, 'utf8'), before);
});
