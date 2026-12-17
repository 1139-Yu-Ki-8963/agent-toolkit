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
import { FORMS, decisionLinkLines, inventoryLinkLines, readPlace, referencePath, shapeLines, writePlace } from '../check-data.mjs';
import { writeFixture } from '../make-sample.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-data-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = writeFixture(path.join(D, 'project'));
const inventoryDir = path.join(project, 'design-inventory-results', '2026-01-10-0900');
const inventory = JSON.parse(fs.readFileSync(path.join(inventoryDir, '画面の見た目の現状調査結果.json'), 'utf8'));
const write = (name, body) => { const f = path.join(D, name); fs.writeFileSync(f, JSON.stringify(body)); return f; };
const V = inventory['値']['色'][0]['内容の番号'];
const V2 = inventory['値']['余白'][0]['内容の番号'];
const P = inventory['部品'][0]['内容の番号'];
const G = inventory['部品のまとまり'][0]['内容の番号'];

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
  bad['外部']['読み込み'][0]['行'] = 3;
  const lines = inventoryLinkLines(write('inv.json', bad), project);
  assert.match(lines.join('\n'), /\/外部\/読み込み\/0\/引用: .*に引用がない/);
});

test('決定の選択のつながりは、値の内容の番号が分類をまたいでどの分類かにあるかと、部品とまとまりの内容の番号があるかを確かめる', () => {
  const sel = (edit = (x) => x) => write('sel.json', edit({ 値: [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: V }, { 値の使いみちのキー: 'spacing', 値の内容の番号: V2 }], 部品: [{ まとまりの内容の番号: G, 部品の内容の番号: P, 区分: '基本' }] }));
  assert.deepEqual(decisionLinkLines(FORMS.selectionLinks, sel(), inventoryDir), [], '色と余白の値は、別の分類でも、どちらもあると見る');
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel((x) => { x['値'][0]['値の内容の番号'] = 'v-ffffffffffffffff'; return x; }), inventoryDir).join('\n'), /\/値\/0\/値の内容の番号: 値 v-ffffffffffffffff が .*のどの分類の値にもない/);
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel((x) => { x['部品'][0]['部品の内容の番号'] = 'p-ffffffffffffffff'; return x; }), inventoryDir).join('\n'), /\/部品\/0\/部品の内容の番号: 値 p-ffffffffffffffff が/);
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel((x) => { x['部品'][0]['まとまりの内容の番号'] = 'g-ffffffffffffffff'; return x; }), inventoryDir).join('\n'), /\/部品\/0\/まとまりの内容の番号: 値 g-ffffffffffffffff が/);
  assert.match(decisionLinkLines(FORMS.selectionLinks, sel(), path.join(D, 'ない'))[0], /読めない/);
});

test('決定の記録のつながりは、作りの入れ子の配列の部品の内容の番号も確かめる', () => {
  const rec = (edit = (x) => x) => write('rec.json', edit({ 値: [{ 値の内容の番号: V }], 部品: [{ まとまりの内容の番号: G, 作り: [{ 部品の内容の番号: P }, { 部品の内容の番号: P }] }] }));
  assert.deepEqual(decisionLinkLines(FORMS.recordLinks, rec(), inventoryDir), []);
  const lines = decisionLinkLines(FORMS.recordLinks, rec((x) => { x['部品'][0]['作り'][1]['部品の内容の番号'] = 'p-ffffffffffffffff'; return x; }), inventoryDir);
  assert.deepEqual(lines.map((l) => l.split(':')[0]), ['/部品/0/作り/1/部品の内容の番号']);
});

test('番号のつながりの基準フォルダは、一時フォルダの別のファイルに書き、読む', () => {
  const tmp = fs.mkdtempSync(path.join(D, 'place-'));
  assert.equal(readPlace(tmp), null);
  writePlace(tmp, inventoryDir);
  assert.equal(readPlace(tmp), inventoryDir);
});
