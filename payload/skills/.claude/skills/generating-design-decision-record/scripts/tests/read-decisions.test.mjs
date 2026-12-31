#!/usr/bin/env node
// 目的: read-decisions.mjs が、決定の記録の JSON の項目「値」と項目「部品」を読み、作りの名前と作りの文字の読み書きが往復し、呼び出しの誤りを終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canonical } from '../choices.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildName, migrateRecord, migrateSelection, parseBuildName, parseDecisions, addSelectionIds } from '../read-decisions.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-decisions.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const build = (name, kind) => { const s = parseBuildName(name); return { 作りの名前: name, タグ: s.tag, 種類の属性: s.attr, クラス: s.classes, 区分: kind, 別のまとまりに移った: false, 部品の内容の番号: 'p-0123456789abcdef' }; };

test('値の決定と部品の決定を読む', () => {
  const file = path.join(D, 'r.json');
  fs.writeFileSync(file, JSON.stringify({
    値: [{ 決定の番号: 'D1', 値の使いみち: '主の色', トークンの名前: 'colors.primary', 値: '#111111', 値の内容の番号: 'v-0123456789abcdef', 根拠: { ファイル: 'a.css', 行: 1, 引用: 'x' }, 使われた回数: 3, 決めた日: '2026-01-01' }],
    部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの内容の番号: 'g-0123456789abcdef', 作り: [build('button.btn', '基本')], 根拠: null, 決めた日: '2026-01-01' }],
  }));
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.problems, []);
  assert.equal(j.values[0].count, 3);
  assert.equal(j.values[0].valueNumber, 'v-0123456789abcdef');
  assert.equal(j.parts[0].groupNumber, 'g-0123456789abcdef');
  assert.deepEqual(j.values[0].evidence, { file: 'a.css', line: 1, quote: 'x' });
  assert.deepEqual(j.parts[0].builds, [{ build: 'button.btn', tag: 'button', attr: null, classes: ['btn'], kind: '基本', moved: false, number: 'p-0123456789abcdef' }]);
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

test('JSON でない文字列と、組でない JSON は、problems に挙げる(項目の形は、形のファイルが確かめる)', () => {
  assert.ok(parseDecisions('{ 値: [').problems[0].startsWith('JSON として読めない'));
  assert.ok(parseDecisions('[]').problems.length > 0);
});

// 前の版の欄の名前(「役割」「役のキー」)は、この試験の中だけで、読み替えの入力として書く。
const OLD_ROLE = '役割';
const OLD_KEY = '役のキー';

test('前の版の決定の記録の欄「役割」は、「値の使いみち」として読み、欄の並びを変えず、識別を先頭に付ける', () => {
  const old = { 値: [{ 決定の番号: 'D1', [OLD_ROLE]: '主の色', トークンの名前: 'colors.primary', 値: '#111111', 値の内容の番号: 'v-0123456789abcdef', 根拠: null, 使われた回数: 3, 決めた日: '2026-01-01' }], 部品: [] };
  const migrated = migrateRecord(old);
  assert.deepEqual(Object.keys(migrated['値'][0]), ['識別', '決定の番号', '値の使いみち', 'トークンの名前', '値', '値の内容の番号', '根拠', '使われた回数', '決めた日']);
  assert.equal(migrated['値'][0]['値の使いみち'], '主の色');
  assert.equal(parseDecisions(JSON.stringify(old)).values[0].role, '主の色');
  // 新しい欄を持つ記録は、そのまま読む。
  assert.deepEqual(migrateRecord(migrated), migrated);
});

test('前の版の決定の選択の欄「役のキー」は、「値の使いみちのキー」として読み、識別と番号を持たない版には付け、持つ版はそのまま読む', () => {
  const old = { 版: 'x', 値: [{ [OLD_KEY]: 'colors.primary', 値の内容の番号: 'v-0123456789abcdef' }], 部品: [] };
  assert.deepEqual(Object.keys(migrateSelection(old)['値'][0]), ['識別', '番号', '値の使いみちのキー', '値の内容の番号']);
  assert.equal(migrateSelection(old)['値'][0]['値の使いみちのキー'], 'colors.primary');
  const now = addSelectionIds({ 値: [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: 'v-0123456789abcdef' }], 部品: [] });
  assert.deepEqual(migrateSelection(now), now);
  assert.deepEqual(migrateSelection('x'), 'x');
});

test('決定の選択の 1 件ごとの識別は中身から決まり、番号は並びの順で、確かめの印は識別と番号を付けても変わらない', () => {
  const sel = { 版: 'x', 値: [{ 値の使いみちのキー: 'spacing', 値の内容の番号: 'v-1' }, { 値の使いみちのキー: 'spacing', 値の内容の番号: 'v-2' }], 部品: [{ まとまりの内容の番号: 'g-1', 部品の内容の番号: 'p-1', 区分: '基本' }], 画面に出た見た目: [{ 使いみち: 'ボタン', 見た目の番号: null }], 文: {}, 食い違い: {} };
  const r = addSelectionIds(sel);
  assert.deepEqual([r['値'][0].番号, r['値'][1].番号, r['部品'][0].番号, r['画面に出た見た目'][0].番号], ['V001', 'V002', 'P001', 'M001']);
  assert.notEqual(r['値'][0].識別, r['値'][1].識別);
  assert.equal(addSelectionIds({ ...sel, 値: [sel['値'][1], sel['値'][0]] })['値'][1].識別, r['値'][0].識別, '並びが違っても、同じ中身は同じ識別になる');
  assert.equal(canonical(r), canonical(sel));
});
