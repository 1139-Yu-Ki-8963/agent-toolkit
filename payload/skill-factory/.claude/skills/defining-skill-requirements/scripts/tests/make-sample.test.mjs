#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに要件定義書と聞き取りの記録の見本の 2 つだけを書き、2 回流しても同じ中身になるかと、引数がないと終了コード 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');

test('見本のフォルダに要件定義書.md と聞き取りの記録.md だけを書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const r1 = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(tmp).sort(), ['聞き取りの記録.md', '要件定義書.md'].sort());
    const doc = fs.readFileSync(path.join(tmp, '要件定義書.md'), 'utf8');
    const record = fs.readFileSync(path.join(tmp, '聞き取りの記録.md'), 'utf8');
    assert.match(doc, /^# 請求書の金額の確認と経理への送付のスキルの要件定義書\n/);
    assert.match(doc, /## 6\. 値の出どころ/);
    assert.match(record, /^# 聞き取りの記録\n/);
    assert.match(record, /## 進んだ段階\n\n事実確認まで/);
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, '要件定義書.md'), 'utf8'), doc);
    assert.equal(fs.readFileSync(path.join(tmp, '聞き取りの記録.md'), 'utf8'), record);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないと終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
