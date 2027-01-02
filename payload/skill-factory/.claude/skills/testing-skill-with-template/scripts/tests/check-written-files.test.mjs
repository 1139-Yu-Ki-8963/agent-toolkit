#!/usr/bin/env node
// 目的: check-written-files.mjs が、書くパスの中身が一時フォルダの中のパスと 1 字も違わないときと書く一覧が 0 件のときに終了コード 0、同じで欄「中断の基準に当たった」が true のときに 3、書くパスがないときと、末尾の改行 1 字でも違うときに 1 と中止の 2 行、引数の誤りと書く一覧のファイルを読めないときに 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-written-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

const staged = path.join(tmp, '書く中身', 'S1-1-実行の記録.md');
const target = path.join(tmp, 'out', 'S1-1-実行の記録.md');
const listFile = path.join(tmp, '書く一覧.json');
fs.mkdirSync(path.dirname(staged), { recursive: true });
fs.writeFileSync(staged, '## 通った step\n1-1\n');
fs.writeFileSync(listFile, JSON.stringify({ 書く一覧: [{ 書くパス: target, 一時フォルダの中のパス: staged }], 中断の基準に当たった: false }));

test('書くパスがないときは 1、末尾の改行が違うときは 1、同じときは 0', () => {
  const r1 = run(listFile, '5-6');
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /^理由: step 5-6 .*S1-1-実行の記録\.md\(ない\)/);
  assert.match(r1.stderr, /\nユーザーが次にすること: /);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, '## 通った step\n1-1');
  const r2 = run(listFile, '5-6');
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /中身が違う/);
  fs.writeFileSync(target, '## 通った step\n1-1\n');
  assert.equal(run(listFile, '5-6').status, 0);
});

test('中身が同じで、欄「中断の基準に当たった」が true のときは 3、中身が違えば 1', () => {
  const stopped = path.join(tmp, '中断の書く一覧.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, '## 通った step\n1-1\n');
  fs.writeFileSync(stopped, JSON.stringify({ 書く一覧: [{ 書くパス: target, 一時フォルダの中のパス: staged }], 中断の基準に当たった: true }));
  assert.equal(run(stopped, '5-6').status, 3);
  fs.writeFileSync(target, 'x\n');
  assert.equal(run(stopped, '5-6').status, 1, '中身が違うときは、中断の基準に当たっていても 1');
  fs.writeFileSync(target, '## 通った step\n1-1\n');
});

test('書く一覧が 0 件のときは 0', () => {
  const empty = path.join(tmp, '空の書く一覧.json');
  fs.writeFileSync(empty, JSON.stringify({ 書く一覧: [] }));
  assert.equal(run(empty, '5-6').status, 0);
});

test('引数がないときと、書く一覧のファイルがないか形が違うときは 2', () => {
  assert.equal(run().status, 2);
  assert.equal(run(listFile, '1-1').status, 2, 'この確かめをしない step の番号は受けない');
  assert.equal(run(path.join(tmp, 'ない.json'), '5-6').status, 2);
  const broken = path.join(tmp, '形が違う.json');
  fs.writeFileSync(broken, JSON.stringify({ 書く一覧: [{ 書くパス: target }] }));
  assert.equal(run(broken, '5-6').status, 2);
});
