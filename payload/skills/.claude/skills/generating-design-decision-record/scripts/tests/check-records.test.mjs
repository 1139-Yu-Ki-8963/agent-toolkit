#!/usr/bin/env node
// 目的: 決まり/check-existing-record.sql が、決定の記録がないときと、形のファイルに合う記録のときに終了コード 0 と件数を出し、JSON として読めないときと、形のファイルに合わない項目(人が読む通し番号しかない古い形を含む)があるときに 1 と中止の 2 行を出し、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/check-existing-record.sql、shared/書き出す.mjs と read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDecisions } from '../read-decisions.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-records-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const record = path.join(SCRIPTS, '../../共通/scripts/shared', '書き出す.mjs');
const RULES = [record, '決まり/check-existing-record.sql'];
const GOOD = {
  値: [{ 決定の番号: 'D1', 値の使いみち: '主の色', トークンの名前: 'colors.primary', 値: '#1A5FB4', 値の内容の番号: 'v-0123456789abcdef', 根拠: { ファイル: 'a.css', 行: 2, 引用: '.a{}' }, 使われた回数: 3, 決めた日: '2026-01-01' }],
  部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの内容の番号: 'g-0123456789abcdef', 作り: [{ 作りの名前: 'button.a', タグ: 'button', 種類の属性: null, クラス: ['a'], 区分: '基本', 別のまとまりに移った: false, 部品の内容の番号: 'p-0123456789abcdef' }], 根拠: null, 決めた日: '2026-01-01' }],
};
// 11 個の項目のうち、値と部品のほかは、形のファイルを満たす最小の中身にする。
const MAX = Object.fromEntries(['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'].map((k) => [k, 0]));
const FULL = (parts) => ({ ...parts, プロジェクト: { name: '見本', description: '説明', 'Overview の文': [] }, 出典: [{ '文書の id': 'S1', 題名: 'DESIGN.mdの決定の記録', 場所: 'DESIGN.mdの決定の記録.json', version: 'なし', 状態: '決定の記録' }], '既にある DESIGN.md': { 形: 'なし', 出典: [], 規則の最大の番号: MAX, sha256: 'なし' }, ルールの文書のトークン: [], 規則: [], 消す規則: [], 入れなかった決まり: [], 雛形: null, 規則の番号の最大: MAX });
const FILE = path.join(D, 'DESIGN.mdの決定の記録.json');
const readRecord = (dir) => spawnSync(process.execPath, [...RULES, `プロジェクト:=${dir}`], { encoding: 'utf8' });

test('記録がないときは、前の決定がないものとして終了コード 0', () => {
  const r = readRecord(D);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { 記録: false, 値: 0, 部品: 0 });
});

test('読める記録は件数を出し、読めない項目と JSON でないファイルは、中止の 2 行と終了コード 1', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(FILE, JSON.stringify(FULL(GOOD)));
  assert.deepEqual(JSON.parse(readRecord(D).stdout), { 記録: true, 値: 1, 部品: 1 });
  fs.writeFileSync(FILE, JSON.stringify(FULL({ ...GOOD, 値: [{ ...GOOD.値[0], 値の内容の番号: undefined, '値の id': 'V001' }] })));
  const r = readRecord(D);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*件が、形のファイルと合わない.*値の内容の番号.*\nユーザーが次にすること: .+/);
  fs.writeFileSync(FILE, '{ 値: [');
  const broken = readRecord(D);
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /JSON として読めない|形のファイルと合わない/);
  assert.deepEqual(parseDecisions(JSON.stringify(GOOD)).problems, []);
});

test('先頭に BOM を持つ記録は、決定を 0 件として進まずに「読めない」で終了コード 1 とし、記録を変えない', { skip: AJV_SKIP }, () => {
  const bom = `\uFEFF${JSON.stringify(FULL(GOOD))}`;
  fs.writeFileSync(FILE, bom);
  const r = readRecord(D);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  // 理由の行は 120 字で切るので、一時フォルダの道が長くても残る頭の字と、このファイルの名前を見る。形の外れの行は「/」で始まるので、「確かめる JSON」で始まるのは読めないときだけ
  assert.match(r.stderr, /^理由: .*DESIGN\.mdの決定の記録\.json の 1 件が、形のファイルと合わない\(確かめる JSON \//);
  assert.equal(fs.readFileSync(FILE, 'utf8'), bom);
});

test('前の決定の読み取りは、部品の作りの種類の属性と区分と、別のまとまりに移った印を読む', () => {
  const part = { ...GOOD.部品[0], 作り: [{ 作りの名前: 'x-widget[type=text].wide', タグ: 'x-widget', 種類の属性: 'text', クラス: ['wide'], 区分: '画面専用', 別のまとまりに移った: true, 部品の内容の番号: 'p-0123456789abcdef' }] };
  const r = parseDecisions(JSON.stringify({ ...GOOD, 部品: [part] }));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.parts[0].builds, [{ build: 'x-widget[type=text].wide', tag: 'x-widget', attr: 'text', classes: ['wide'], kind: '画面専用', moved: true, number: 'p-0123456789abcdef' }]);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, RULES, { encoding: 'utf8' }).status, 2);
});

test('前の版の欄「役割」を持つ記録は、「値の使いみち」として読み、終了コード 0 と件数を出す。新しい版の記録は、古い欄を受けない', { skip: AJV_SKIP }, () => {
  const oldItem = Object.fromEntries(Object.entries(GOOD.値[0]).map(([k, v]) => [k === '値の使いみち' ? '役割' : k, v]));
  fs.writeFileSync(FILE, JSON.stringify(FULL({ ...GOOD, 値: [oldItem] })));
  assert.deepEqual(JSON.parse(readRecord(D).stdout), { 記録: true, 値: 1, 部品: 1 });
  // 形のファイルそのものは、新しい欄だけを受ける。
  const shape = spawnSync(process.execPath, [path.join(SCRIPTS, '../../共通/scripts/shared', '確かめる.mjs'), '形', path.join(SCRIPTS, '..', 'references', 'DESIGN.mdの決定の記録.schema.json'), FILE], { encoding: 'utf8' });
  assert.equal(shape.status, 1);
});
