#!/usr/bin/env node
// 目的: make-sample.mjs が、架空の入力から崩れのレポートの見本を 1 つ書き、2 回流しても 1 字も違わず、引数の誤りで 2 を返すかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: scripts/make-sample.mjs と、scripts/tests/.fixtures/render-report-sample/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');

test('見本を書き、2 回流しても同じ中身で、引数の誤りは 2', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
    assert.equal(spawnSync(process.execPath, [script, a]).status, 0);
    assert.equal(spawnSync(process.execPath, [script, b]).status, 0);
    assert.deepEqual(fs.readdirSync(a).sort(), ['会員の一覧.崩れのレポート-2件を選んだ状態.html', '会員の一覧.崩れのレポート-今後も直さないの状態.html', '会員の一覧.崩れのレポート.html'].sort());
    const html = fs.readFileSync(path.join(a, '会員の一覧.崩れのレポート.html'), 'utf8');
    assert.equal(html, fs.readFileSync(path.join(b, '会員の一覧.崩れのレポート.html'), 'utf8'));
    // 書いた見本が、ファイルの先頭から HTML の文書の宣言で始まることを見るため。
    assert.match(html, /^<!doctype html>/);
    assert.equal(spawnSync(process.execPath, [script]).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
