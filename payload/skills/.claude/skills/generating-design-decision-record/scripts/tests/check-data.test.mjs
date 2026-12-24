#!/usr/bin/env node
// 目的: check-data.mjs が、共通の確かめの写しで形とつながりを確かめ、共通のつながりの確かめで指せない値の内容の番号(分類ごとの配列の入れ子の先)と入れ子の配列の作りの部品の内容の番号を確かめ、番号のつながりの基準フォルダを一時フォルダに書いて読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-data.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FORMS, decisionLinkLines, inventoryLinkLines, readChecked, readPlace, referencePath, shapeLines, writeChecked, writePlace } from '../check-data.mjs';
import { writeFixture } from '../make-sample.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-data-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
// 架空のプロジェクトを作る部品は、書く JSON を Ajv で確かめる。Ajv がないときは、下のすべてのテストを飛ばすので、作らない
const project = AJV_SKIP ? '' : writeFixture(path.join(D, 'project'));
const inventoryDir = path.join(project, 'design-inventory-results', '2026-01-10-0900');
const inventory = AJV_SKIP ? null : JSON.parse(fs.readFileSync(path.join(inventoryDir, '画面の見た目の現状調査結果.json'), 'utf8'));
const write = (name, body) => { const f = path.join(D, name); fs.writeFileSync(f, JSON.stringify(body)); return f; };
const V = inventory?.['値']['色'][0]['内容の番号'];
const V2 = inventory?.['値']['余白'][0]['内容の番号'];
const P = inventory?.['部品'][0]['内容の番号'];
const G = inventory?.['部品のまとまり'][0]['内容の番号'];

test('形のファイルは、すべて JSON Schema として読め、決まった名前で references/ にある', { skip: AJV_SKIP }, () => {
  for (const name of Object.values(FORMS)) assert.ok(fs.existsSync(referencePath(name)), name);
  assert.deepEqual(shapeLines(FORMS.inventory, path.join(inventoryDir, '画面の見た目の現状調査結果.json')), []);
});

test('形の外れは、欄の場所と直し方を持つ行で返し、読めないファイルも行で返す', { skip: AJV_SKIP }, () => {
  const lines = shapeLines(FORMS.selection, write('s.json', { 版: 'x' }));
  assert.ok(lines.length > 0);
  assert.ok(lines.every((l) => l.includes('直し方')), lines.join('\n'));
  assert.match(shapeLines(FORMS.selection, path.join(D, 'ない.json'))[0], /読めない/);
});

test('画面の見た目の現状調査結果の引用は、プロジェクトのファイルの行にあるかを確かめる', { skip: AJV_SKIP }, () => {
  const file = path.join(inventoryDir, '画面の見た目の現状調査結果.json');
  assert.deepEqual(inventoryLinkLines(file, project), []);
  const bad = JSON.parse(fs.readFileSync(file, 'utf8'));
  const at = bad['引用の一覧'].findIndex((q) => q['id'] === bad['外部']['読み込み'][0]['引用の番号'][0]);
  bad['引用の一覧'][at]['行'] = 3;
  const lines = inventoryLinkLines(write('inv.json', bad), project);
  assert.match(lines.join('\n'), new RegExp(`/引用の一覧/${at}/引用: .*に引用がない`));
});

test('決定の選択のつながりは、値の内容の番号が分類をまたいでどの分類かにあるかと、部品とまとまりの内容の番号があるかを確かめる', { skip: AJV_SKIP }, () => {
  const sel = (edit = (x) => x) => write('sel.json', edit({ 値: [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: V }, { 値の使いみちのキー: 'spacing', 値の内容の番号: V2 }], 部品: [{ まとまりの内容の番号: G, 部品の内容の番号: P, 区分: '基本' }] }));
  assert.deepEqual(decisionLinkLines(FORMS.selectionLinks, sel(), inventoryDir), [], '色と余白の値は、別の分類でも、どちらもあると見る');
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel((x) => { x['値'][0]['値の内容の番号'] = 'v-ffffffffffffffff'; return x; }), inventoryDir).join('\n'), /\/値\/0\/値の内容の番号: 値 v-ffffffffffffffff が .*のどの分類の値にもない/);
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel((x) => { x['部品'][0]['部品の内容の番号'] = 'p-ffffffffffffffff'; return x; }), inventoryDir).join('\n'), /\/部品\/0\/部品の内容の番号: 値 p-ffffffffffffffff が/);
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel((x) => { x['部品'][0]['まとまりの内容の番号'] = 'g-ffffffffffffffff'; return x; }), inventoryDir).join('\n'), /\/部品\/0\/まとまりの内容の番号: 値 g-ffffffffffffffff が/);
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel(), path.join(D, 'ない'))[0], /読めない/);
});

test('決定の記録のつながりは、作りの入れ子の配列の部品の内容の番号も確かめる', { skip: AJV_SKIP }, () => {
  const rec = (edit = (x) => x) => write('rec.json', edit({ 値: [{ 値の内容の番号: V }], 部品: [{ まとまりの内容の番号: G, 作り: [{ 部品の内容の番号: P }, { 部品の内容の番号: P }] }] }));
  assert.deepEqual(decisionLinkLines(FORMS.recordLinks, rec(), inventoryDir), []);
  const lines = decisionLinkLines(FORMS.recordLinks, rec((x) => { x['部品'][0]['作り'][1]['部品の内容の番号'] = 'p-ffffffffffffffff'; return x; }), inventoryDir);
  assert.deepEqual(lines.map((l) => l.split(':')[0]), ['/部品/0/作り/1/部品の内容の番号']);
});

test('画面で測った見た目の番号は、決定の選択でも決定の記録でも、画面の見た目の現状調査結果の同じ使いみちの見た目の種類にあるかを確かめ、使わない(null)の選びは確かめない', { skip: AJV_SKIP }, () => {
  const dir = path.join(D, 'measured');
  fs.mkdirSync(dir);
  const M = 'm-0123456789abcdef';
  fs.writeFileSync(path.join(dir, '画面の見た目の現状調査結果.json'), JSON.stringify({ 値: {}, 部品: [], 部品のまとまり: [], 画面の測定: { 画面に出た部品: [{ 使いみち: 'ボタン', 見た目の種類: [{ 内容の番号: M }] }] } }));
  for (const [list, key] of [[FORMS.selectionLinks, '画面に出た見た目'], [FORMS.recordLinks, '画面に出た部品の見た目']]) {
    const lines = (use, number, where = dir) => decisionLinkLines(list, write('look.json', { 値: [], 部品: [], [key]: [{ 使いみち: use, 見た目の番号: number }] }), where).join('\n');
    assert.equal(lines('ボタン', M), '');
    assert.equal(lines('ボタン', null), '');
    assert.match(lines('ボタン', 'm-ffffffffffffffff'), /見た目の番号: 値 m-ffffffffffffffff が .*使いみち ボタン の見た目の種類にない。直し方/);
    assert.match(lines('画面の題名', M), /使いみち 画面の題名 の見た目の種類にない/);
    assert.match(lines('ボタン', M, inventoryDir), /見た目の種類にない/, '画面の測定を持たない結果');
  }
});

test('番号のつながりの基準フォルダは、一時フォルダの別のファイルに書き、読む。ないときは、つながりの確かめを飛ばさずに、理由を持つ例外を投げる', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(D, 'place-'));
  assert.throws(() => readPlace(tmp), /画面の見た目の現状調査結果の場所\.json がない/);
  writePlace(tmp, inventoryDir);
  assert.equal(readPlace(tmp), inventoryDir);
});

test('一時フォルダの JSON は、書いた直後と読む直前に形を確かめ、合わないときは欄の場所を持つ例外を投げる', { skip: AJV_SKIP }, () => {
  const file = path.join(D, '前の例文.json');
  writeChecked(file, FORMS.carried, { 例文: [] });
  assert.deepEqual(readChecked(file, FORMS.carried), { 例文: [] });
  assert.throws(() => writeChecked(file, FORMS.carried, { 例文: 1 }), /前の例文\.json が、形のファイルと合わない\(\/例文/);
  assert.throws(() => readChecked(file, FORMS.carried), /形のファイルと合わない/);
});

test('決定の記録のつながりは、値と部品の根拠の引用が、プロジェクトのそのファイルのその行にあるかを確かめ、根拠がない決定は確かめない', { skip: AJV_SKIP }, () => {
  const project = fs.mkdtempSync(path.join(D, 'evidence-'));
  fs.writeFileSync(path.join(project, 'a.css'), '.a{}\r\n  .b{color:red}\r\n');
  const lines = (evidence) => decisionLinkLines(FORMS.recordLinks, write('evidence.json', { 値: [{ 値の内容の番号: V, 根拠: evidence }], 部品: [{ まとまりの内容の番号: G, 作り: [], 根拠: evidence }] }), inventoryDir, project);
  assert.deepEqual(lines({ ファイル: 'a.css', 行: 2, 引用: '.b{color:red}' }), []);
  assert.deepEqual(lines(null), []);
  assert.match(lines({ ファイル: 'a.css', 行: 1, 引用: '.b{color:red}' }).join('\n'), /^\/値\/0\/根拠\/引用: a\.css の 1 行に引用がない.*\n\/部品\/0\/根拠\/引用: /);
  assert.match(lines({ ファイル: 'a.css', 行: 9, 引用: '.b' })[0], /^\/値\/0\/根拠\/行: a\.css は 3 行で、9 行がない/);
  assert.match(lines({ ファイル: 'b.css', 行: 1, 引用: '.b' })[0], /^\/値\/0\/根拠\/ファイル: ファイル b\.css がない/);
});
