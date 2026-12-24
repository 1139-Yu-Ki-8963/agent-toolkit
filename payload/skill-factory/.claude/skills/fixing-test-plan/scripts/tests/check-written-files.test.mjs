#!/usr/bin/env node
// 目的: check-written-files.mjs が、書くパスの中身が一時フォルダの中のパスと 1 字も違わないときと書く一覧が 0 件のときに終了コード 0、書くパスがないときと、末尾の改行 1 字でも違うときに 1 と中止の 2 行、引数の誤りと書く一覧のファイルを読めないときに 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-written-files.mjs。スクリプトが読む references/書く一覧.schema.json と、.tools/ の Ajv 一式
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

const staged = path.join(tmp, '書く中身', 'テスト計画書.md');
const target = path.join(tmp, 'out', 'テスト計画書.md');
const listFile = path.join(tmp, '書く一覧.json');
fs.mkdirSync(path.dirname(staged), { recursive: true });
fs.writeFileSync(staged, '# summarizing-logs のテスト計画書\n');
fs.writeFileSync(listFile, JSON.stringify({ 書き換えの有無: '書く', 書く一覧: [{ 書くパス: target, 一時フォルダの中のパス: staged }], 上書き: [target], 変更なし: [] }));

test('書くパスがないときは 1、末尾の改行が違うときは 1、同じときは 0', { skip: AJV_SKIP }, () => {
  const r1 = run(listFile);
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /^理由: .*テスト計画書\.md\(ない\)/);
  assert.match(r1.stderr, /\nユーザーが次にすること: /);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, '# summarizing-logs のテスト計画書');
  const r2 = run(listFile);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /中身が違う/);
  fs.writeFileSync(target, '# summarizing-logs のテスト計画書\n');
  assert.equal(run(listFile).status, 0);
});

test('書く一覧が 0 件のときは 0', { skip: AJV_SKIP }, () => {
  const empty = path.join(tmp, '空', '書く一覧.json');
  fs.mkdirSync(path.dirname(empty));
  fs.writeFileSync(empty, JSON.stringify({ 書き換えの有無: '変更なし', 書く一覧: [], 上書き: [], 変更なし: [target] }));
  assert.equal(run(empty).status, 0);
});

test('引数がないときと、書く一覧のファイルがないか形が違うときは 2', { skip: AJV_SKIP }, () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'ない', '書く一覧.json')).status, 2);
  const broken = path.join(tmp, '形が違う', '書く一覧.json');
  fs.mkdirSync(path.dirname(broken));
  fs.writeFileSync(broken, JSON.stringify({ 書く一覧: [{ 書くパス: target }] }));
  const r = run(broken);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /\/書く一覧\/0\/一時フォルダの中のパス: 必須の欄がない/);
});
