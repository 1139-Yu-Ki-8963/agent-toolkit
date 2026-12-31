#!/usr/bin/env node
// 目的: record-ids.mjs が、決定の記録の項目に、中身から作る識別と通し番号を付け、同じ中身には同じ識別を、材料が同じ 2 件には違う識別を付け、前の版の記録に番号を付け、中身と合わない番号を見つけることを確かめる
// 引数: なし
// 読むもの: ../record-ids.mjs
// 書くもの: なし
// 終了コード: 0 は全件の合格、1 は不合格
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { addRecordIds, fillRecordIds, recordIdProblems } from '../../../共通/scripts/record-ids.mjs';

const at = (文, 行 = 1) => ({ '文書の id': 'S1', ファイル: null, 行, 文 });
const record = () => ({
  出典: [{ '文書の id': 'S1', 題名: '見本の決まり', 場所: 'docs/a.md', version: '1', 状態: '新規' }],
  '既にある DESIGN.md': { 形: 'なし', 出典: [{ '文書の id': 'S1', 題名: '見本の決まり', 場所: 'docs/a.md', version: '0' }] },
  ルールの文書のトークン: [{ トークンの名前: 'colors.text', 値: '#111111', 出典: at('文字の色') }],
  規則: [
    { 頭の語: 'Colors', 番号: 1, 出典: at('文字の色は黒'), 採らなかった決まり: [{ ...at('文字の色は灰'), 採らなかった理由: '食い違う' }] },
    { 頭の語: 'Colors', 番号: 2, 出典: at('枠の色は青'), 採らなかった決まり: [{ ...at('枠の色は赤'), 採らなかった理由: '食い違う' }] },
  ],
  入れなかった決まり: [{ ...at('四半期ごとに更新する'), 入れなかった理由: '合否が決まらない' }],
});

test('すべての項目に識別を付け、番号を持たない項目に、記録の全体で重ならない通し番号を付ける', () => {
  const r = addRecordIds(record());
  assert.match(r.出典[0].識別, /^s-[0-9a-f]{16}$/);
  assert.equal(r['既にある DESIGN.md'].出典[0].識別, r.出典[0].識別, '同じ場所の出典は、同じ識別になる');
  assert.deepEqual([r.ルールの文書のトークン[0].番号, r.入れなかった決まり[0].番号], ['T001', 'E001']);
  assert.deepEqual(r.規則.map((x) => [x.番号, x.採らなかった決まり[0].番号]), [[1, 'R001'], [2, 'R002']], '規則は、決めた番号のままにする');
  assert.deepEqual(addRecordIds(r), r, '何度付けても同じ結果になる');
});

test('識別は、行、番号、空白の違いでは変わらず、文が変わると変わる。材料が同じ 2 件は、識別を分ける', () => {
  const base = addRecordIds(record()).規則[0].識別;
  const change = (fn) => { const j = record(); fn(j); return addRecordIds(j).規則; };
  assert.equal(change((j) => { j.規則[0].番号 = 9; j.規則[0].出典.行 = 30; j.規則[0].出典.文 = ' 文字の色は黒\n'; })[0].識別, base);
  assert.notEqual(change((j) => { j.規則[0].出典.文 = '文字の色は白'; })[0].識別, base);
  const twin = change((j) => { j.規則[1].出典 = { ...j.規則[0].出典 }; });
  assert.notEqual(twin[0].識別, twin[1].識別);
});

test('前の版の記録には番号を付け、識別を 1 件でも持つ記録と、組でない値は、そのまま返す', () => {
  assert.deepEqual(fillRecordIds(record()), addRecordIds(record()));
  const partial = addRecordIds(record());
  delete partial.規則[0].識別;
  assert.deepEqual(fillRecordIds(partial), partial);
  assert.deepEqual(fillRecordIds([]), []);
});

test('中身と合わない識別と、並びの順と違う番号を見つける', () => {
  assert.deepEqual(recordIdProblems(addRecordIds(record())), []);
  assert.deepEqual(recordIdProblems(record()), [], '前の版の記録は、確かめない');
  const bad = addRecordIds(record());
  bad.規則[1].出典.文 = '枠の色は緑';
  bad.入れなかった決まり[0].番号 = 'E009';
  const lines = recordIdProblems(bad);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^規則 の 2 件目の識別が/);
  assert.match(lines[1], /^入れなかった決まり の 1 件目の番号が.*E001/);
});

test('値、部品、画面に出た部品の見た目には識別だけを、Overview の文には識別と番号を付け、前の版の記録の Overview の文とトークンの出典には、行を null で補う', () => {
  const old = { 値: [{ 決定の番号: 'D1', トークンの名前: 'colors.text' }], 部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの内容の番号: 'g-1' }], 画面に出た部品の見た目: [{ 決定の番号: 'D3', 使いみち: 'ボタン' }], プロジェクト: { name: 'a', 'Overview の文': [{ '文書の id': 'S1', ファイル: null, 文: '始めに' }] }, ルールの文書のトークン: [{ トークンの名前: 'colors.text', 値: '#111111', 出典: { '文書の id': 'S1', ファイル: null, 文: '文字の色' } }] };
  const r = fillRecordIds(old);
  assert.match(r.値[0].識別, /^dv-[0-9a-f]{16}$/);
  assert.match(r.部品[0].識別, /^dp-[0-9a-f]{16}$/);
  assert.match(r.画面に出た部品の見た目[0].識別, /^dl-[0-9a-f]{16}$/);
  assert.match(r.プロジェクト['Overview の文'][0].識別, /^o-[0-9a-f]{16}$/);
  assert.deepEqual([r.プロジェクト['Overview の文'][0].番号, r.プロジェクト['Overview の文'][0].行, r.ルールの文書のトークン[0].出典.行], ['O001', null, null]);
  const bad = structuredClone(r);
  bad.値[0].トークンの名前 = 'colors.border';
  assert.match(recordIdProblems(bad)[0], /^値 の 1 件目の識別が/);
});
