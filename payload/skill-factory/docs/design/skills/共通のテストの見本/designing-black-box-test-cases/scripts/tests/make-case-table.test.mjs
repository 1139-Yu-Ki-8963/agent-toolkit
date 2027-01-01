#!/usr/bin/env node
// 目的: scripts/決まり/まとめ.sql/テストケースの表.sql が、途中の結果の JSON からテストケースの表を書き、誤りを終了コードで返すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/まとめ.sql/テストケースの表.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { argv } from './呼び方.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (...args) => spawnSync(process.execPath, argv(scripts, 'make-case-table.mjs', args), { encoding: 'utf8' });

test('表を書き、縦棒を逃がし、0 件のときは「なし」を書く', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'case-table-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const src = path.join(tmp, 'r.json'), out = path.join(tmp, 't.md');
  fs.writeFileSync(src, JSON.stringify({ 決まりと突き合わせたテストケース: [{ ID: 'T1', 対象: 'a|b', 手順: [{ 手順: '押す', 期待結果: '出る' }] }] }));
  assert.equal(run(src, out).status, 0);
  assert.match(fs.readFileSync(out, 'utf8'), /\| T1 \| a\\\|b \|.*1\. 押す \| 1\. 出る \|/);
  fs.writeFileSync(src, JSON.stringify({ 期待結果の漏れを見たテストケース: [] }));
  run(src, out);
  assert.equal(fs.readFileSync(out, 'utf8'), 'なし\n');
});

test('欄がないと 1、引数の誤りは 2 を返す', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'case-table-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const src = path.join(tmp, 'r.json');
  fs.writeFileSync(src, '{}');
  assert.equal(run(src, path.join(tmp, 't.md')).status, 1);
  assert.equal(run(src).status, 2);
});
