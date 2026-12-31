#!/usr/bin/env node
// 目的: read-decisions.mjs が、決定の記録の JSON の項目「値」と項目「部品」を読み、作りの名前と作りの文字の読み書きが往復し、呼び出しの誤りを終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildName, compareGroups, migrateRecord, parseBuildName, parseDecisions } from '../read-decisions.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-decisions.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const build = (name, kind) => { const s = parseBuildName(name); return { 作りの名前: name, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: kind, 別のまとまりに移った: false, 部品の内容の番号: 'p-0000000000000009' }; };

test('値の決定と部品の決定を読む', () => {
  const file = path.join(D, 'r.json');
  fs.writeFileSync(file, JSON.stringify({
    値: [{ 決定の番号: 'D1', 値の使いみち: '主の色', トークンの名前: 'colors.primary', 値: '#111111', 値の内容の番号: 'v-0000000000000004', 根拠: { ファイル: 'a.css', 行: 1, 引用: 'x' }, 使われた回数: 3, 決めた日: '2026-01-01' }],
    部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの内容の番号: 'g-0000000000000001', 作り: [build('button.btn', '基本')], 根拠: null, 決めた日: '2026-01-01' }],
  }));
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.problems, []);
  assert.equal(j.values[0].count, 3);
  assert.equal(j.values[0].contentId, 'v-0000000000000004');
  assert.equal(j.parts[0].group, 'g-0000000000000001');
  assert.deepEqual(j.values[0].evidence, { file: 'a.css', line: 1, quote: 'x' });
  assert.deepEqual(j.parts[0].builds, [{ build: 'button.btn', tag: 'button', attr: null, classes: ['btn'], kind: '基本', moved: false, contentId: 'p-0000000000000009' }]);
  assert.equal(j.parts[0].evidence, null);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(D, 'ない.json')]).status, 2);
});

test('作りの名前は、種類の属性とクラスを持つ作りも、閉じ括弧や逆引用符を含むクラスも、組み立てと読み取りで往復できる', () => {
  for (const b of ['button.btn', 'button', 'button.w-[calc(1px)]', 'a`b', 'x-widget[type=text].wide', 'input[type=checkbox]', 'x-widget[type=text]']) {
    const s = parseBuildName(b);
    assert.equal(buildName({ tag: s.tag, attr: s.attr, classes: s.classes }), b, b);
  }
  assert.deepEqual(parseBuildName('x-widget[type=text].wide'), { tag: 'x-widget', attr: 'text', classes: ['wide'] });
  assert.deepEqual(parseBuildName('button.btn.btn-small'), { tag: 'button', attr: null, classes: ['btn', 'btn-small'] });
});

test('JSON でない文字列は problems に挙げ、画面の見た目の現状調査結果を渡すと、まとまりの内容の番号を通し番号にする', () => {
  assert.ok(parseDecisions('{ 値: [').problems[0].startsWith('JSON として読めない'));
  assert.ok(parseDecisions('[]').problems.length > 0);
  const rec = JSON.stringify({ 値: [], 部品: [{ 決定の番号: 'D2', タグ: 'a', まとまりの内容の番号: 'g-0000000000000001', 作り: [build('a.x', '基本')], 根拠: null, 決めた日: '2026-01-01' }, { 決定の番号: 'D3', タグ: 'b', まとまりの内容の番号: 'g-0000000000000002', 作り: [build('b.x', '基本')], 根拠: null, 決めた日: '2026-01-01' }] });
  const inv = { 部品のまとまり: [{ id: 'G007', 内容の番号: 'g-0000000000000001' }] };
  const r = parseDecisions(rec, inv);
  assert.deepEqual(r.parts.map((p) => p.group), ['G007', 'g-0000000000000002']);
  assert.deepEqual(r.parts.map((p) => p.groupContentId), ['g-0000000000000001', 'g-0000000000000002']);
  assert.deepEqual(['G010', 'G002', 'g-2', 'g-1'].sort(compareGroups), ['G002', 'G010', 'g-1', 'g-2']);
});

test('前の版の決定の記録の欄「役割」は、「値の使いみち」として読み、欄の並びを変えず、識別を先頭に付ける', () => {
  // 前の版の欄の名前は、この試験の中だけで、読み替えの入力として書く。
  const old = { 値: [{ 決定の番号: 'D1', 役割: '主の色', トークンの名前: 'colors.primary', 値: '#111111', 値の内容の番号: 'v-0000000000000004', 根拠: null, 使われた回数: 3, 決めた日: '2026-01-01' }], 部品: [] };
  const migrated = migrateRecord(old);
  assert.deepEqual(Object.keys(migrated['値'][0]), ['識別', '決定の番号', '値の使いみち', 'トークンの名前', '値', '値の内容の番号', '根拠', '使われた回数', '決めた日']);
  assert.equal(parseDecisions(JSON.stringify(old)).values[0].role, '主の色');
  assert.deepEqual(migrateRecord(migrated), migrated);
});
