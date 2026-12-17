#!/usr/bin/env node
// 目的: check-existing-record.mjs が、決定の記録がないときと、読める記録のときに終了コード 0 と件数を出し、JSON として読めないときと、項目「値」と項目「部品」に読めない項目があるときに 1 と中止の 2 行を出し、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-existing-record.mjs と read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDecisions } from '../read-decisions.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-existing-record.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-existing-record-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const GOOD = {
  値: [{ 決定の番号: 'D1', 役割: '主の色', トークンの名前: 'colors.primary', 値: '#1A5FB4', '値の id': 'V001', 根拠: { ファイル: 'a.css', 行: 2, 引用: '.a{}' }, 使われた回数: 3, 決めた日: '2026-01-01' }],
  部品: [{ 決定の番号: 'D2', タグ: 'button', まとまりの番号: 'G001', 作り: [{ 作りの名前: 'button.a', タグ: 'button', 種類の属性: null, クラス: ['a'], 区分: '基本', 別のまとまりに移った: false }], 根拠: null, 決めた日: '2026-01-01' }],
};
const FILE = path.join(D, 'DESIGN.mdの決定の記録.json');
const run = (dir) => spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });

test('記録がないときは、前の決定がないものとして終了コード 0', () => {
  const r = run(D);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { 記録: false, 値: 0, 部品: 0 });
});

test('読める記録は件数を出し、読めない項目と JSON でないファイルは、中止の 2 行と終了コード 1', () => {
  fs.writeFileSync(FILE, JSON.stringify(GOOD));
  assert.deepEqual(JSON.parse(run(D).stdout), { 記録: true, 値: 1, 部品: 1 });
  fs.writeFileSync(FILE, JSON.stringify({ ...GOOD, 値: [{ ...GOOD.値[0], '値の id': undefined }] }));
  const r = run(D);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*1 件が、決めた形で読めない.*\nユーザーが次にすること: .+/);
  fs.writeFileSync(FILE, '{ 値: [');
  const broken = run(D);
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /JSON として読めない/);
  assert.deepEqual(parseDecisions(JSON.stringify(GOOD)).problems, []);
});

test('前の決定の読み取りは、部品の作りの種類の属性と区分と、別のまとまりに移った印を読む', () => {
  const part = { ...GOOD.部品[0], 作り: [{ 作りの名前: 'x-widget[type=text].wide', タグ: 'x-widget', 種類の属性: 'text', クラス: ['wide'], 区分: '画面専用', 別のまとまりに移った: true }] };
  const r = parseDecisions(JSON.stringify({ ...GOOD, 部品: [part] }));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.parts[0].builds, [{ build: 'x-widget[type=text].wide', tag: 'x-widget', attr: 'text', classes: ['wide'], kind: '画面専用', moved: true }]);
  assert.ok(parseDecisions(JSON.stringify({ ...GOOD, 部品: [{ ...part, 作り: [{ ...part.作り[0], 区分: '大事' }] }] })).problems.length > 0);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
