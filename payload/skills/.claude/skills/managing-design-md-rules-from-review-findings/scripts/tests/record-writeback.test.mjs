#!/usr/bin/env node
// 目的: apply-writeback.mjs と make-plan.mjs が、前の版の決定の記録(識別なし)を読んで新しい形で書き戻し、書いた記録が形とつながりに合い、中身と合わない番号と指す先のない番号と、書き戻しで加わった指す先のない引用で止まり、前からある引用の外れでは止まらないことを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと references/ の形のファイルとつながりの一覧
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { apply } from '../apply-writeback.mjs';
import { HERE, StopError, guardRecordLinks, guardRecordShape, parseDesignMd, readJson, readRecord, writeJson } from '../common.mjs';
import { buildPlans } from '../make-plan.mjs';
import { DESIGN_MD, decisionRecord, writeProject } from '../make-sample.mjs';
import { addRecordIds, recordIdProblems } from '../record-ids.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'record-writeback-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const hex = (prefix) => `${prefix}${'0'.repeat(16)}`;
const at = (文) => ({ '文書の id': 'S1', ファイル: null, 行: 1, 文 });
const evidence = { ファイル: 'src/a.css', 行: 2, 引用: 'color: #333333;' };
const rule = (番号, 文) => ({
  頭の語: 'Colors', 番号, 見出し: `Colors-0${番号}`, 規則の文: 文, 出典: at(文), 重さ: '直す', 確かめる場所: 'コード',
  合格の例: 'a', 違反の例: 'b', トークン: [], 番号の由来: '新規', 採らなかった決まり: [{ ...at(`${文}の反対`), 採らなかった理由: '食い違う' }],
});

// 値、部品、Overview の文、トークン、採らなかった決まりを持つ記録
const fullRecord = () => addRecordIds({
  ...decisionRecord(),
  値: [{ 決定の番号: 'D1', 値の使いみち: '本文の色', トークンの名前: 'colors.text', 値: '#333333', 値の内容の番号: hex('v-'), 根拠: { ...evidence }, 使われた回数: 1, 決めた日: '2026-12-01' }],
  部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの内容の番号: hex('g-'), 作り: [{ 作りの名前: '基本', タグ: 'button', 種類の属性: null, クラス: [], 区分: '基本', 別のまとまりに移った: false, 部品の内容の番号: hex('p-') }], 根拠: { ...evidence }, 決めた日: '2026-12-01' }],
  プロジェクト: { name: '見本の画面', description: '架空の画面の見本', 'Overview の文': [{ '文書の id': 'S1', ファイル: null, 行: null, 文: '始めに' }] },
  ルールの文書のトークン: [{ トークンの名前: 'colors.text', 値: '#1A1A1C', 出典: { ...at('文字の色'), 行: null } }],
  規則: [rule(1, '文字の色は黒'), rule(2, '枠の色は青')],
});

// 前の版の記録。識別と通し番号を持たず、Overview の文とトークンの出典は行も持たない
const oldForm = (record) => {
  const strip = (x, keys) => { for (const k of keys) delete x[k]; };
  const j = structuredClone(record);
  for (const x of [...j.値, ...j.部品, ...j.出典, ...j.規則]) strip(x, ['識別']);
  for (const x of [...j.プロジェクト['Overview の文'], ...j.ルールの文書のトークン, ...j.規則.flatMap((r) => r.採らなかった決まり)]) strip(x, ['識別', '番号']);
  for (const x of [...j.プロジェクト['Overview の文'], ...j.ルールの文書のトークン.map((t) => t.出典)]) strip(x, ['行']);
  return j;
};

let count = 0;
// 記録と、Colors-01 を消す承認済みの案を持つ見本のプロジェクトを作る
function setup(record) {
  const project = path.join(tmp, `p${count += 1}`);
  writeProject(project);
  const inventory = path.join(project, 'design-inventory-results', '2026-12-01-0900');
  writeJson(path.join(inventory, '画面の見た目の現状調査結果.json'), { 値: { 色: [{ 内容の番号: hex('v-') }] }, 部品: [{ 内容の番号: hex('p-') }], 部品のまとまり: [{ 内容の番号: hex('g-') }] });
  const recordPath = path.join(project, 'DESIGN.mdの決定の記録.json');
  writeJson(recordPath, record);
  const rec = path.join(project, 'ui-review-writeback');
  const hash = 'a'.repeat(64);
  const planItem = { 単位: 'Colors-01', 種類: '剪定', 規則の番号: 'Colors-01', 写し先: 'color', 移す先: 'lint', 決定の記録に書く規則: null, 消す規則: 'Colors-01', 根拠: { 回数: 3, 箇所数: 1, 回の識別: ['ui-0000000000000001'] }, 識別: `plan-${'0'.repeat(16)}`, 番号: 'P001', 内容のハッシュ: hash };
  const planPath = path.join(rec, '書き戻しの案.json');
  writeJson(planPath, { 作った日時: '2026-12-20T09:00', 案: [planItem] });
  writeJson(path.join(rec, '承認の記録.json'), { 承認: [{ 識別: `appr-${'0'.repeat(16)}`, 番号: 'A001', 案の識別: planItem.識別, 内容のハッシュ: hash, 答え: '承認', 決めた日: '2026-12-20' }] });
  writeJson(path.join(rec, '指摘の回の記録.json'), { 回: [] });
  return { project, rec, planPath, recordPath, inventory };
}

// 指摘の回の記録は形が 1 件以上の回を求めるので、見本の回を 1 件持たせる
function withRun(s) {
  writeJson(path.join(s.rec, '指摘の回の記録.json'), { 回: [{ 回の識別: 'ui-0000000000000001', 出どころ: 'checking-ui-against-design-md', 日時: '2026-12-20T09:00', 元のファイル: null, 指摘: [] }] });
  return s;
}

const run = (s) => apply(s.project, s.rec, s.planPath, '2026-12-20');

test('前の版の記録を読んで書き戻すと、新しい形になり、形と番号とつながりに合う', { skip: AJV_SKIP }, () => {
  const s = withRun(setup(oldForm(fullRecord())));
  assert.match(run(s), /書き換えた/);
  const out = readJson(s.recordPath);
  guardRecordShape(out);
  assert.deepEqual(recordIdProblems(out), []);
  guardRecordLinks(out, {}, s.inventory, s.project);
  assert.match(out.値[0].識別, /^dv-/);
  assert.deepEqual([out.プロジェクト['Overview の文'][0].番号, out.プロジェクト['Overview の文'][0].行, out.ルールの文書のトークン[0].出典.行], ['O001', null, null]);
  assert.deepEqual(out.規則.map((r) => [r.見出し, r.採らなかった決まり[0].番号]), [['Colors-02', 'R001']], '規則を消すと、通し番号を詰める');
  assert.match(run(s), /変更なし/);
});

test('中身と合わない番号を持つ記録は、何も書かずに止まる', { skip: AJV_SKIP }, () => {
  for (const edit of [(j) => { j.規則[1].出典.文 = '枠の色は緑'; }, (j) => { j.ルールの文書のトークン[0].番号 = 'T009'; }]) {
    const record = fullRecord();
    edit(record);
    const s = withRun(setup(record));
    const before = fs.readFileSync(s.recordPath, 'utf8');
    const stops = (e) => e instanceof StopError && e.code === 1 && /番号が中身と合わない/.test(e.message);
    assert.throws(() => run(s), stops);
    assert.throws(() => readRecord(s.recordPath), stops);
    assert.equal(fs.readFileSync(s.recordPath, 'utf8'), before);
    writeJson(path.join(s.project, 'sorted.json'), {});
    const r = spawnSync(process.execPath, [path.join(HERE, 'make-plan.mjs'), s.project, s.rec, path.join(s.project, 'sorted.json'), path.join(s.project, 'sorted.json'), path.join(s.project, 'out')], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /番号が中身と合わない/);
  }
});

test('指す先のない番号を持つ記録は、何も書かずに止まる', { skip: AJV_SKIP }, () => {
  const record = fullRecord();
  record.部品[0].作り[0].部品の内容の番号 = `p-${'9'.repeat(16)}`;
  const s = withRun(setup(record));
  const before = fs.readFileSync(s.recordPath, 'utf8');
  assert.throws(() => run(s), (e) => e instanceof StopError && e.code === 1 && /\/部品\/0\/作り\/0\/部品の内容の番号/.test(e.message));
  assert.equal(fs.readFileSync(s.recordPath, 'utf8'), before);
});

test('指摘を直して前の決定の根拠の行が変わったあとも書き戻し、書き戻しで加わった引用の外れでは止まる', { skip: AJV_SKIP }, () => {
  const good = fullRecord();
  const stale = fullRecord();
  stale.値[0].根拠.行 = 1;
  const s = withRun(setup(stale));
  assert.match(run(s), /書き換えた/);
  assert.equal(readJson(s.recordPath).値[0].根拠.行, 1);
  assert.throws(() => guardRecordLinks(stale, good, s.inventory, s.project), (e) => e instanceof StopError && /\/値\/0\/根拠\/引用/.test(e.message));
});

test('決定の記録の規則から作る案は、中身から作る番号を持たない', () => {
  const unit = { 単位: 'Colors-01', 出どころ: ['lint'], 規則の文: 'x', 回数: 2, 箇所数: 2, 回の識別: ['a'], 状態: '書き戻す', 既にある規則の番号: 'Colors-01', 重さ: '直す', 確かめる場所: 'コード', 違反の例: { 引用: 'x' } };
  const judged = { 書き戻し: [{ 単位: 'Colors-01', 頭の語: 'Colors', 原因の規則の番号: 'Colors-01', 規則の文: 'y', 合格の例: 'z', トークン: [] }], 写し先: [] };
  const [planItem] = buildPlans({ sorted: { 単位: [unit], トークンの候補: [] }, judged, record: fullRecord(), design: parseDesignMd(DESIGN_MD) }).plans;
  const written = planItem.決定の記録に書く規則;
  assert.equal('識別' in written, false);
  assert.deepEqual(Object.keys(written.採らなかった決まり[0]).filter((k) => k === '識別' || k === '番号'), []);
  assert.equal(written.番号, 1);
});
