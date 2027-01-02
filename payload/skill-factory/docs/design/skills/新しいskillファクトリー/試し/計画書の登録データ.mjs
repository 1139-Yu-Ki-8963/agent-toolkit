#!/usr/bin/env node
// 目的: テスト計画書の登録データ 1 枚から、計画書を登録する。必要な欄が抜けると、理由を付けて断り、DB を変えない
// 引数: "<設計のフォルダ>" "<DB>" "<登録データのファイル>"(登録データがなければ、空の登録データを作る)
// 読むもの: 設計のフォルダの SQL と 確かめ/テスト計画書/条件の一覧.md。 書くもの: 登録データ、DB。 終了コード: 0 は登録データを作ったか登録した。1 は断った。2 は引数の誤り
import fs from 'node:fs'; import path from 'node:path';
import { blankForm, explain, insertRow, openDesign, q, readForm, rowsOf } from './行の登録データ.mjs';

const P = ['skill'];
const PARTS = [
  ['test_plan', '計画書', ['skill', 'status', 'first_way', 'first_kind', 'scope']], ['test_stop_step', '中止を確かめるstep', P], ['test_output_place', '出力の置き場', P], ['test_element', '確かめる要素', ['skill', 'checkable']], ['test_script', 'スクリプト', P],
  ['test_viewpoint', '観点', ['skill', 'applied']], ['test_technique_row', '技法', P], ['test_technique_element', '技法を当てる要素', ['skill', 'used']], ['test_setup', '前提の状況', P], ['test_setup_item', '前提の置き方', P], ['test_setup_edit', '前提で変える箇所', ['skill', 'kind']],
  ['test_case', 'ケース', ['skill', 'viewpoint_applied']], ['test_case_element', 'ケースが確かめる要素', ['skill', 'checkable']], ['test_case_expect', 'ケースの期待', ['skill', 'way']], ['test_case_basis', '期待の根拠', P], ['test_case_count', '数える単位', P], ['test_count_exempt', '数えない単位', P],
  ['test_viewpoint_element', '観点の要素', P], ['test_viewpoint_technique', '観点の技法', ['skill', 'used']], ['test_scenario', 'シナリオ', P], ['test_scenario_case', 'シナリオのケース', ['skill', 'way']], ['test_scenario_phase', 'シナリオのphase', P],
];
// 表の中で、種類を持たない列の値は、DB の既定の値を使う。根拠の way は、そのケースの way を写す
const [design, dbFile, formFile] = process.argv.slice(2);
if (!formFile) { console.error('引数が足りない。node 計画書の登録データ.mjs "<設計のフォルダ>" "<DB>" "<登録データのファイル>"'); process.exit(2); }
const db = openDesign(design, dbFile);
if (!fs.existsSync(formFile)) { fs.writeFileSync(formFile, blankForm(db, PARTS, [['スキル', 'テストするスキルの名前(DB に登録済みのもの)']])); console.log(`空の登録データを作った: ${formFile}`); process.exit(0); }
const list = path.join(design, '確かめ', 'テスト計画書', '条件の一覧.md');
const conditions = new Map(fs.readFileSync(list, 'utf8').split('\n').map((l) => /^- [^|]*\| ([^|]*?) \| (\w+) \|/.exec(l)).filter(Boolean).map((m) => [m[2], m[1]]));
let form; try { form = readForm(formFile); } catch (e) { console.log(`登録データを JSON として読めない: ${e.message}`); process.exit(1); }
const skill = form.スキル; const errors = [];
const at = (where, table, row, fn) => { try { fn(); } catch (e) { errors.push(`${where}: ${explain(db, table, row, e, conditions)}`); } };
db.exec('BEGIN');
let first; const ways = new Map();
for (const [table, label] of PARTS) rowsOf(form[label]).forEach((r, i) => {
  const row = { skill, ...r };
  if (table === 'test_plan') { first = row.first_case_no; delete row.first_case_no; }
  if (table === 'test_case') ways.set(row.case_no, row.way);
  if (table === 'test_case_basis') row.way ??= ways.get(row.case_no);
  if (table !== 'test_plan' && errors.some((e) => e.startsWith('計画書'))) return; // 計画書の行が入らないと、ほかの行は全部、指す先がなくなる
  at(`${label}[${i}]`, table, row, () => insertRow(db, table, row));
});
if (!rowsOf(form.計画書).length) errors.push('計画書: 行がない');
if (!errors.length && first !== undefined) at('計画書[0].first_case_no', 'test_plan', { skill, first_case_no: first }, () => db.prepare('UPDATE test_plan SET first_case_no = ? WHERE skill = ?').run(first, skill));
// 確定の条件は、DB のトリガーが見る。残っている違反は、ビュー test_violation から出す
const seal = (status) => { try { db.prepare('UPDATE test_plan SET status = ? WHERE skill = ?').run(status, skill); return true; }
  catch (e) { const rows = q(db, "SELECT rule, target FROM test_violation WHERE skill = ? AND (stage = 'ケース' OR ? = 'シナリオ確定')", skill, status); errors.push(...(rows.length ? rows.map((v) => `${status}にできない: ${v.rule}(${v.target})`) : [e.message])); return false; } };
let status = '下書き';
if (!errors.length && seal('ケース確定')) status = 'ケース確定';
if (!errors.length && rowsOf(form.シナリオ).length && seal('シナリオ確定')) status = 'シナリオ確定';
if (errors.length) { db.exec('ROLLBACK'); console.log(`断った(DB は変えていない)。${errors.length} 件:\n${errors.map((e) => `- ${e}`).join('\n')}`); process.exit(1); }
db.exec('COMMIT'); console.log(`登録した: ${skill} のテスト計画書(状態 ${status})`);
