#!/usr/bin/env node
// 目的: read-choice.mjs が、版が合う承認の入れる候補の番号を出し、選択のファイルがないとき、版が違うとき、番号が候補にないときに終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-choice.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendApproval, readChecked } from '../choice-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const list = path.join(tmp, '確かめた部品の候補.json');
const make = (n) => fs.writeFileSync(list, JSON.stringify({ 候補: Array.from({ length: n }, (_, i) => ({ 番号: i + 1, 名前: `div.c${i + 1}`, ファイル: 'a.js', 行: i + 1, 引用: 'x', 部品と見た理由: '理由' })), 外した候補: [] }));
make(3);
const results = path.join(tmp, 'r');
fs.mkdirSync(results);
const run = () => spawnSync(process.execPath, [path.join(HERE, '..', 'read-choice.mjs'), list, results], { encoding: 'utf8' });

test('選択のファイルがないときは、終了コード 1 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  const r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('版が合う最後の承認の番号を、標準出力に出す', { skip: AJV_SKIP }, () => {
  appendApproval(results, readChecked(list), [1, 2], '2026-01-15');
  appendApproval(results, readChecked(list), [3], '2026-01-16');
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 入れる候補の番号: [3] });
});

test('一覧が変わって版が合わなくなると、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  make(4);
  const r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /合わない/);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'read-choice.mjs')]).status, 2);
});
