#!/usr/bin/env node
// 目的: read-decisions.mjs が、決定の記録の値の行と部品の行を、基本、変種、画面専用の作りに分けて読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dsh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));

import { parseDecisions } from '../read-decisions.mjs';

test('部品の行から、まとまりの id と、基本と変種と画面専用の作りを読む', () => {
  const j = parseDecisions('## 部品\n\n- D7: button の部品 G001は、`button.btn`(基本)、`button.btn.btn-small`(変種) のどれかの作りにしなければならない(画面専用: `button.btn.order-only`、`button.btn.x`)。根拠: a.html:3 `<button>`。決めた日: 2026-01-10。\n- D8: a の部品 G002は、`a.link`(基本) のどれかの作りにしなければならない(画面専用: なし)。根拠: b:1。決めた日: 2026-01-10。\n');
  assert.equal(j.parts.length, 2);
  assert.deepEqual(j.parts[0].builds.map((b) => `${b.build}:${b.kind}`), ['button.btn:基本', 'button.btn.btn-small:変種', 'button.btn.order-only:画面専用', 'button.btn.x:画面専用']);
  assert.equal(j.parts[0].group, 'G001');
  assert.equal(j.parts[0].evidence, 'a.html:3 `<button>`');
  assert.deepEqual(j.parts[1].builds, [{ build: 'a.link', kind: '基本' }]);
});

test('値の行から、役割とトークンの名前と値と使われた回数を読む', () => {
  const j = parseDecisions('## 値\n\n- D1: 主の色(primary)は `#1A5FB4` とする。根拠: a.css:3 `color:#1A5FB4;`(使われた回数 5)。決めた日: 2026-01-10。\n');
  assert.deepEqual(j.values, [{ id: 'D1', role: '主の色', token: 'primary', value: '#1A5FB4', evidence: 'a.css:3 `color:#1A5FB4;`', count: 5 }]);
});

test('コマンドで標準出力に JSON を出し、読めないときは終了コード 2', () => {
  const f = path.join(tmp, 'rec.md');
  fs.writeFileSync(f, '## 部品\n');
  assert.equal(run('read-decisions.mjs', f).status, 0);
  assert.equal(run('read-decisions.mjs', path.join(tmp, 'ない.md')).status, 2);
});

test('使わない作りは画面専用にせず、作りがすべて使わないまとまりも画面専用にしない', () => {
  const j = parseDecisions('## 部品\n\n- D1: button の部品 G001は、`button.btn`(基本) のどれかの作りにしなければならない(画面専用: `button.a`、使わない: `button.b`、`button.c`)。根拠: x:1。決めた日: 2026-01-10。\n- D2: a の部品 G002は、使う作りがない(画面専用: なし、使わない: `a.x`、`a.y`)。根拠: y:1。決めた日: 2026-01-10。\n');
  assert.deepEqual(j.parts[0].builds.map((b) => `${b.build}:${b.kind}`), ['button.btn:基本', 'button.a:画面専用', 'button.b:使わない', 'button.c:使わない']);
  assert.deepEqual(j.parts[1].builds, [{ build: 'a.x', kind: '使わない' }, { build: 'a.y', kind: '使わない' }]);
});

test('閉じ括弧や逆引用符を含む作りも、区分を正しく読む', () => {
  const j = parseDecisions('## 部品\n\n- D1: button の部品 G001は、`button.btn`(基本) のどれかの作りにしなければならない(画面専用: `button.w-[calc(1px)]`、使わない: ``button.a`b``)。根拠: x:1。決めた日: 2026-01-10。\n');
  assert.deepEqual(j.parts[0].builds, [{ build: 'button.btn', kind: '基本' }, { build: 'button.w-[calc(1px)]', kind: '画面専用' }, { build: 'button.a`b', kind: '使わない' }]);
});
