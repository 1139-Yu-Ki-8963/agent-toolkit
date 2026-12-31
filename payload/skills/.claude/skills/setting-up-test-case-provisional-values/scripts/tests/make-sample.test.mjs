#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに HTML と表示の .txt だけを書き(JSON は書かない)、2 回流しても同じ中身になり、入力の JSON を書き換えず、引数がないときに終了コード 2 を返すかを確かめる。
// 引数: なし
// 読むもの: ../make-sample.mjs、./make-sample-input/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const source = path.join(here, 'make-sample-input', 'テストケース-単体.json');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
// OS によってフォルダを読む順が違っても、2 回の中身を同じ順で比べるため。
const snapshot = (dir) => Object.fromEntries(fs.readdirSync(dir).sort().map((n) => [n, fs.readFileSync(path.join(dir, n), 'utf8')]));
if (AJV_SKIP) {
  console.log(`make-sample.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
try {
  const before = sha(source);
  const dir = path.join(tmp, '見本');
  const first = run(dir);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['テスト仕様書-単体-仮を決めた版-1.html', '仮を決めました.txt'].sort());
  const shown = fs.readFileSync(path.join(dir, '仮を決めました.txt'), 'utf8');
  assert.ok(shown.startsWith('**仮を決めました**'), '表示の 1 行目は見出し');
  assert.ok(shown.includes('決めた仮の件数: 3 件') && shown.includes('今は決めない仮の件数: 1 件'), '件数が入る');
  assert.ok(shown.includes('- 新しい版のテストケースの JSON: テストケース-単体-仮を決めた版-1.json') && shown.includes('- テスト仕様書の HTML: テスト仕様書-単体-仮を決めた版-1.html'), '新しい版の名前');
  assert.ok(shown.includes('- 前提条件の仮は決まったが、文に決めていない仮が残るテストケース: TC-001'), '前提条件の仮が外れる行');
  const html = fs.readFileSync(path.join(dir, 'テスト仕様書-単体-仮を決めた版-1.html'), 'utf8');
  assert.ok(html.includes('年齢を入れてください'), '仮-4 の答えは、値が入る文に合う架空の値で、HTML に出る');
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
