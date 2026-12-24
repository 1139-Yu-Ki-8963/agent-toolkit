#!/usr/bin/env node
// 目的: check-written-files.mjs が、書くパスの中身が一時フォルダの中のパスと 1 字も違わないときと書く一覧が 0 件のときに終了コード 0、書くパスがないときと、末尾の改行 1 字でも違うときに 1 と中止の 2 行、書く一覧のファイルを読めないか形が違うときに 1、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-written-files.mjs、references/ の形のファイル、ajv-skip.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

const staged = path.join(tmp, '書く中身', '構成の案.md');
const target = path.join(tmp, 'out', '構成の案.md');
const listFile = path.join(tmp, '書く一覧.json');
fs.mkdirSync(path.dirname(staged), { recursive: true });
fs.writeFileSync(staged, '# checking-logsの構成の案\n');
fs.writeFileSync(listFile, JSON.stringify({ 書く一覧: [{ 書くパス: target, 一時フォルダの中のパス: staged }], 変更なし: [] }));

test('書くパスがないときは 1、末尾の改行が違うときは 1、同じときは 0', { skip: AJV_SKIP }, () => {
  const r1 = run(listFile);
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /^理由: .*構成の案\.md\(ない\)/);
  assert.match(r1.stderr, /\nユーザーが次にすること: /);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, '# checking-logsの構成の案');
  const r2 = run(listFile);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /中身が違う/);
  fs.writeFileSync(target, '# checking-logsの構成の案\n');
  assert.equal(run(listFile).status, 0);
});

test('書く一覧が 0 件のときは 0', { skip: AJV_SKIP }, () => {
  const empty = path.join(tmp, '空の書く一覧.json');
  fs.writeFileSync(empty, JSON.stringify({ 書く一覧: [], 変更なし: [target] }));
  assert.equal(run(empty).status, 0);
});

test('引数がないときは 2、書く一覧のファイルがないか形が違うときは 1', { skip: AJV_SKIP }, () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'ない.json')).status, 1);
  const broken = path.join(tmp, '形が違う.json');
  fs.writeFileSync(broken, JSON.stringify({ 書く一覧: [{ 書くパス: target }] }));
  assert.equal(run(broken).status, 1);
});
