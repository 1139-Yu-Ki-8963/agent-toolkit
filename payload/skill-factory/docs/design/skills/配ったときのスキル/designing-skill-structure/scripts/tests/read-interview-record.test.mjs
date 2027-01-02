#!/usr/bin/env node
// 目的: read-interview-record.mjs が、章「調査の結果」「調べた範囲」を持つ聞き取りの記録から全文と 2 つの章の本文を JSON で出し、読めないときと章がないときに、理由とユーザーが次にすることの 2 行で止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の read-interview-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-interview-record.mjs');
const doc = '# 聞き取りの記録\n\n## 調査の結果\n\n重なる既にあるスキルはない\n\n## 調べた範囲\n\nskills/\n\n## 判定\n\nなし\n';
const run = (text) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-interview-record-'));
  try {
    const file = path.join(tmp, '聞き取りの記録.md');
    if (text !== null) fs.writeFileSync(file, text);
    return spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

test('2 つの章を持つ聞き取りの記録から、全文と章の本文を出す', () => {
  const r = run(doc);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 全文: doc, 調査の結果: '重なる既にあるスキルはない', 調べた範囲: 'skills/' });
});

test('読めないときと、章がないときは止める', () => {
  for (const [text, word] of [[null, /読めない/], [doc.replace('## 調べた範囲', '## 範囲'), /章 調べた範囲 がない/]]) {
    const r = run(text);
    assert.equal(r.status, 1);
    // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
    assert.match(r.stderr, word);
  }
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
