#!/usr/bin/env node
// 目的: make-plan.mjs が、書き戻す単位から規則の追加と規則の強化を、機械へ移す単位から写し先つきの案を、剪定する単位から消す規則を作り、番号と内容のハッシュを付けるかを確かめる
// 引数: なし
// 読むもの: なし(見本の DESIGN.md と決定の記録を make-sample.mjs から読む)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DESIGN_MD, decisionRecord } from '../make-sample.mjs';
import { addRecordIds } from '../../../共通/scripts/record-ids.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { HERE, SKILL_DIR, applyPlansToRecord, parseDesignMd } from '../common.mjs';

// 決まりが書く案と、表示の「機械へ移せない単位」を返す。問題の行があるときは、その理由を投げる
function buildPlans({ sorted, judged, record, design }) {
  const 値 = Object.fromEntries(['プロジェクト', '記録の置き場', '仕分け', '判断', '結果'].map((n) => [n, { 値: '/x' }]));
  const r = judgeSync({ rules: `${HERE}/決まり/まとめ.sql/書き戻しの案.sql`, inputs: { スキルのフォルダ: { 値: SKILL_DIR }, ...値, 入力: { 中身: { 決定: record, 設計: design, 回: [{ 日時: '2026-12-20T09:00' }], 仕分け: sorted, 判断: judged } } } });
  if (r.問題.length) throw new Error(r.問題[0].理由);
  return { plans: r.出す物.書く[0].json.案, unmovable: JSON.parse(r.出す物.表示[0]).機械へ移せない単位 };
}
const design = parseDesignMd(DESIGN_MD);
const record = decisionRecord();
const unit = (name, state, extra = {}) => ({ 単位: name, 出どころ: ['lint'], 規則の文: name, 回数: 2, 箇所数: 3, 回の識別: ['a', 'b'], 最初の回: 'a', 最後の回: 'b', 状態: state, 状態の理由: '理由', 既にある規則の番号: null, 重さ: '直す', 確かめる場所: 'コード', 違反の例: { ファイル: 'a.css', 行: 2, 引用: 'color: #333;' }, 書き戻しの記録の最新の件: null, ...extra });
const sorted = (units) => ({ 基準: { 繰り返しの回数: 2, 剪定の回数: 3 }, 単位: units, 規則の候補: ['Colors-01'], トークンの候補: ['colors.text'] });
const writeJudge = (unitName, head, cause) => ({ 単位: unitName, 頭の語: head, 原因の規則の番号: cause, 根拠: null, 規則の文: '文字の色は `colors.text` とする', 合格の例: '`color: #1A1A1C`', トークン: ['colors.text'] });

test('原因の規則がないときは規則の追加で、頭の語ごとの最大の番号の次を付ける', () => {
  const { plans } = buildPlans({ sorted: sorted([unit('u1', '書き戻す'), unit('u2', '書き戻す')]), judged: { 書き戻し: [writeJudge('u1', 'Colors', 'なし'), writeJudge('u2', 'Colors', 'なし')], 写し先: [] }, record, design });
  assert.deepEqual(plans.map((p) => p.規則の番号), ['Colors-02', 'Colors-03']);
  assert.equal(plans[0].種類, '規則の追加');
  assert.equal(plans[0].決定の記録に書く規則.番号の由来, '新規');
  assert.equal(plans[0].決定の記録に書く規則.出典['文書の id'], 'S1');
  assert.equal(plans[0].決定の記録に書く規則.違反の例, 'color: #333;');
  assert.deepEqual(plans.map((p) => p.番号), ['P001', 'P002']);
  assert.match(plans[0].識別, /^plan-[0-9a-f]{16}$/);
  assert.match(plans[0].内容のハッシュ, /^[0-9a-f]{64}$/);
});

test('既にある規則が原因のときは規則の強化で、重さは重いほうに上げる', () => {
  const d = parseDesignMd(DESIGN_MD.replace('- 重さ: 直す', '- 重さ: できれば直す'));
  const { plans } = buildPlans({ sorted: sorted([unit('Colors-01', '書き戻す', { 既にある規則の番号: 'Colors-01' })]), judged: { 書き戻し: [writeJudge('Colors-01', 'Colors', 'Colors-01')], 写し先: [] }, record, design: d });
  assert.equal(plans[0].種類, '規則の強化');
  assert.equal(plans[0].決定の記録に書く規則.重さ, '直す');
  assert.equal(plans[0].決定の記録に書く規則.番号の由来, '既にある規則 Colors-01');
});

test('機械へ移す単位は、写し先つきの案になり、写し先がなしの単位は、移せない単位に出る', () => {
  const u = unit('Colors-01', '機械へ移す', { 既にある規則の番号: 'Colors-01', 確かめる場所: 'コード' });
  const ev = { ファイル: 'DESIGN.md', 行: 1, 引用: 'x' };
  const moved = buildPlans({ sorted: sorted([u]), judged: { 書き戻し: [], 写し先: [{ 単位: 'Colors-01', 写し先: 'color', 規則の文: '文字の色は `colors.text` の値だけにする', 根拠: ev }] }, record, design });
  assert.equal(moved.plans[0].種類, '機械へ移す');
  assert.equal(moved.plans[0].写し先, 'color');
  assert.equal(moved.plans[0].移す先, 'lint');
  const none = buildPlans({ sorted: sorted([u]), judged: { 書き戻し: [], 写し先: [{ 単位: 'Colors-01', 写し先: 'なし', 規則の文: null, 根拠: ev }] }, record, design });
  assert.deepEqual(none.unmovable, ['Colors-01']);
  assert.equal(none.plans.length, 0);
});

test('剪定する単位は、消す規則の案になり、適用すると規則を消す規則へ移す', () => {
  const last = { 種類: '移した', 回の識別: 'ui-1', 規則の番号: 'Colors-01', 写し先: 'color', 移した先: 'lint' };
  const { plans } = buildPlans({ sorted: sorted([unit('Colors-01', '剪定する', { 既にある規則の番号: 'Colors-01', 書き戻しの記録の最新の件: last })]), judged: { 書き戻し: [], 写し先: [] }, record, design });
  assert.equal(plans[0].種類, '剪定');
  assert.equal(plans[0].消す規則, 'Colors-01');
  const base = structuredClone(record);
  base.規則.push({ 頭の語: 'Colors', 番号: 1, 見出し: 'Colors-01' });
  const next = applyPlansToRecord(base, plans);
  assert.deepEqual(next.消す規則, ['Colors-01']);
  assert.equal(next.規則.length, 0);
  assert.equal(base.規則.length, 1, '元の記録は変えない');
});

test('DESIGN.md にも決定の記録にもない規則を指す単位は、止まる', () => {
  assert.throws(() => buildPlans({ sorted: sorted([unit('Colors-09', '書き戻す', { 既にある規則の番号: 'Colors-09' })]), judged: { 書き戻し: [writeJudge('Colors-09', 'Colors', 'Colors-09')], 写し先: [] }, record, design }), /決定の記録にも DESIGN.md にもない/);
});

test('決定の記録の規則から作る案は、中身から作る番号を持たない', () => {
  const at = (文) => ({ '文書の id': 'S1', ファイル: null, 行: 1, 文 });
  const full = addRecordIds({ ...structuredClone(record), 規則: [{ 頭の語: 'Colors', 番号: 1, 見出し: 'Colors-01', 規則の文: '文字の色は黒', 出典: at('文字の色は黒'), 重さ: '直す', 確かめる場所: 'コード', 合格の例: 'a', 違反の例: 'b', トークン: [], 番号の由来: '新規', 採らなかった決まり: [{ ...at('文字の色は黒の反対'), 採らなかった理由: '食い違う' }] }] });
  assert.ok(full.規則[0].識別 && full.規則[0].採らなかった決まり[0].番号);
  const [planItem] = buildPlans({ sorted: sorted([unit('Colors-01', '書き戻す', { 既にある規則の番号: 'Colors-01' })]), judged: { 書き戻し: [writeJudge('Colors-01', 'Colors', 'Colors-01')], 写し先: [] }, record: full, design }).plans;
  const written = planItem.決定の記録に書く規則;
  assert.equal('識別' in written, false);
  assert.deepEqual(Object.keys(written.採らなかった決まり[0]).filter((k) => k === '識別' || k === '番号'), []);
  assert.equal(written.番号, 1);
});
