#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに新しい版の JSON、決めた記録、HTML、表示の .txt を書き、2 回流しても同じ中身になり、入力の JSON を書き換えず、引数がないときに終了コード 2 を返すかを確かめる。
// 引数: なし
// 読むもの: ../make-sample.mjs、./make-sample-input/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const source = path.join(here, 'make-sample-input', 'テストケース-単体.json');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const snapshot = (dir) => Object.fromEntries(fs.readdirSync(dir).sort().map((n) => [n, fs.readFileSync(path.join(dir, n), 'utf8')]));
try {
  const before = sha(source);
  const dir = path.join(tmp, '見本');
  const first = run(dir);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(fs.readdirSync(dir).map((n) => n.replace(/-\d+\.(json|html)$/, '-N.$1')).sort(), ['テストケース-単体-N.json', 'テスト仕様書-単体-N.html', '仮を決めました.txt', '決めた記録-単体.json'].sort());
  const shown = fs.readFileSync(path.join(dir, '仮を決めました.txt'), 'utf8');
  assert.ok(shown.startsWith('**仮を決めました**'), '表示の 1 行目は見出し');
  assert.ok(shown.includes('決めた仮の件数: 3 件') && shown.includes('今は決めない仮の件数: 1 件'), '件数が入る');
  const rec = JSON.parse(fs.readFileSync(path.join(dir, '決めた記録-単体.json'), 'utf8'));
  assert.equal(rec.決めた記録.length, 3);
  assert.ok(rec.決めた記録.every((r) => r.決めた日 === '2026-12-17' && r.決めた人 === '鈴木'), '決めた日は固定、決めた人は答えの行');
  const one = snapshot(dir);
  assert.equal(run(dir).status, 0);
  const two = snapshot(dir);
  assert.deepEqual(two, one, '2 回流しても、中身が 1 字も違わない');
  const other = path.join(tmp, '別の見本');
  assert.equal(run(other).status, 0, '別のフォルダでも書ける');
  assert.deepEqual(snapshot(other), one, '別のフォルダに書いても、中身が 1 字も違わない');
  assert.equal(sha(source), before, '入力の JSON を書き換えない');
  const none = run();
  assert.equal(none.status, 2, '引数がないときは 2');
  assert.ok(none.stderr.length > 0, '引数がないときは標準エラーに理由を出す');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
