#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/入力の確かめ.sql が、入れ子の配列の番号、分類ごとの値の番号、使いみちごとの見た目の番号、入れ子の根拠の引用を、つながりの一覧の行のとおりに突き合わせ、外れの行に欄の場所と直し方を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/入力の確かめ.sql、../共通/references/DESIGN.mdの決定の記録.つながり.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'record-links-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const HERE = path.dirname(fileURLToPath(import.meta.url));
const inventory = { 値: { 色: [{ 内容の番号: 'v-1' }], 余白: [{ 内容の番号: 'v-2' }] }, 部品: [{ 内容の番号: 'p-1' }], 部品のまとまり: [{ 内容の番号: 'g-1' }], 画面の測定: { 画面に出た部品: [{ 使いみち: 'ボタン', 見た目の種類: [{ 内容の番号: 'm-1' }] }] } };
const values = { 段: 'links', プロジェクト: D, 形の道: path.join(HERE, '..', '..', 'references', 'DESIGN.mdの決定の記録.schema.json'), 決め直す: '決', 調べ直す: '調', 測り直す: '測' };
// 番号が指す先と引用だけを見る(項目の並びと、番号が中身から作る番号と同じかは check-inputs.test.mjs)
const links = (r) => judgeSync({ rules: path.join(HERE, '..', '決まり/まとめ.sql/入力の確かめ.sql'), inputs: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { 値: v }])), made: { 決定の記録: r, 画面の見た目の現状調査結果: inventory } }).問題.filter((p) => !/項目の並び|から作る番号/.test(p.理由)).map((p) => `${p.場所.replace('決定の記録 ', '')}: ${p.理由}`);
fs.writeFileSync(path.join(D, 'a.css'), '.a{}\n.b{color:red}\n');
const E = { ファイル: 'a.css', 行: 2, 引用: '.b{color:red}' };
const record = (edit) => {
  const r = { 値: [{ 値の内容の番号: 'v-1', 根拠: { ...E } }, { 値の内容の番号: 'v-2', 根拠: null }], 部品: [{ まとまりの内容の番号: 'g-1', 作り: [{ タグ: 'a', 部品の内容の番号: 'p-1' }], 根拠: { ...E } }], 画面に出た部品の見た目: [{ 使いみち: 'ボタン', 見た目の番号: 'm-1' }] };
  edit?.(r);
  return links(r);
};

test('すべての番号と引用が指す先にある記録は、外れを出さない', () => {
  assert.deepEqual(record(), []);
  assert.deepEqual(record((r) => { delete r.画面に出た部品の見た目; }), [], '画面で測った見た目を持たない記録');
});

test('指す先がない番号と引用は、1 件ごとに、欄の場所と直し方を持つ 1 行になる', () => {
  const cases = [
    [(r) => { r.値[1].値の内容の番号 = 'v-9'; }, '/値/1/値の内容の番号'],
    [(r) => { r.部品[0].まとまりの内容の番号 = 'g-9'; }, '/部品/0/まとまりの内容の番号'],
    [(r) => { r.部品[0].作り[0].部品の内容の番号 = 'p-9'; }, '/部品/0/作り/0/部品の内容の番号'],
    [(r) => { r.画面に出た部品の見た目[0].使いみち = '入力欄'; }, '/画面に出た部品の見た目/0/見た目の番号'],
    [(r) => { r.値[0].根拠.行 = 1; }, '/値/0/根拠/引用'],
    [(r) => { r.部品[0].根拠.ファイル = 'b.css'; }, '/部品/0/根拠/ファイル'],
  ];
  for (const [edit, at] of cases) {
    const lines = record(edit);
    assert.deepEqual(lines.map((l) => l.split(':')[0]), [at]);
    assert.ok(lines[0].includes('。直し方: '), lines[0]);
  }
});

test('引用は、空白の数の違いを同じとみなし、行とファイルがないときは、ないとする', () => {
  assert.equal(record((r) => { r.値[0].根拠 = { ...E, 引用: ' .b{color:red} ' }; }).length === 0, true);
  assert.equal(record((r) => { r.値[0].根拠 = { ...E, 行: 50 }; }).length === 0, false);
  assert.equal(record((r) => { r.値[0].根拠 = { ...E, ファイル: 'b.css' }; }).length === 0, false);
});
