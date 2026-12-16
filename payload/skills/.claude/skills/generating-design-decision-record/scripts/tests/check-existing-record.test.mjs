#!/usr/bin/env node
// 目的: check-existing-record.mjs が、決定の記録がないときと、読める記録のときに終了コード 0 と件数を出し、章「値」と章「部品」に読めない D 行があるときに 1 と中止の 2 行を出し、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-existing-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unreadableLines } from '../check-existing-record.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-existing-record.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-existing-record-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const GOOD = '# x\n\n## 値\n\n- D1: 主の色(colors.primary)は `#1A5FB4` とする。根拠: a.css:2 `.a{}`(使われた回数 3)。決めた日: 2026-01-01。\n\n## 部品\n\n- D2: button の部品 G001は、`button.a`(基本) のどれかの作りにしなければならない(画面専用: なし、使わない: なし)。根拠: a.html:1。決めた日: 2026-01-01。\n';
const run = (dir) => spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });

test('記録がないときは、前の決定がないものとして終了コード 0', () => {
  const r = run(D);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { 記録: false, 値: 0, 部品: 0 });
});

test('読める記録は件数を出し、読めない D 行は、中止の 2 行と終了コード 1', () => {
  fs.writeFileSync(path.join(D, 'DESIGN.mdの決定の記録.md'), GOOD);
  assert.deepEqual(JSON.parse(run(D).stdout), { 記録: true, 値: 1, 部品: 1 });
  fs.writeFileSync(path.join(D, 'DESIGN.mdの決定の記録.md'), GOOD.replace('とする。根拠', 'にする。根拠'));
  const r = run(D);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*1 行が、決めた形で読めない.*\nユーザーが次にすること: .+/);
  assert.equal(unreadableLines(GOOD).length, 0);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
