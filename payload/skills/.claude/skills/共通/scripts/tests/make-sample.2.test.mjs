#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに準備情報と準備情報の HTML を書き、2 回流しても 1 字も違わないことと、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs と、assets/準備情報.json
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
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const hasTools = fs.existsSync(path.join(here, '..', '..', '.tools', 'node_modules', 'eta'));

test('見本を書き、2 回流しても同じ中身になる', { skip: AJV_SKIP || (hasTools ? false : 'スキルのツールのフォルダに eta がない') }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const a = path.join(tmp, 'a');
    const b = path.join(tmp, 'b');
    for (const d of [a, b]) assert.equal(spawnSync(process.execPath, [script, d], { encoding: 'utf8' }).status, 0);
    const info = JSON.parse(fs.readFileSync(path.join(a, 'e2e', 'info', '準備情報.json'), 'utf8'));
    assert.ok(info['プロジェクトが持つ部品'].every((x) => x.識別 && x.番号), '部品の項目が、識別と番号を持つ');
    const html = fs.readFileSync(path.join(a, 'e2e', 'reports', '準備情報.html'), 'utf8');
    assert.ok(html.includes('注文の店 E2E テスト準備情報') && html.includes('プロジェクトが持つ部品'));
    assert.equal(html, fs.readFileSync(path.join(b, 'e2e', 'reports', '準備情報.html'), 'utf8'));
    // 見本の HTML が、パスワードの欄と値を持たないことを確かめるため
    assert.ok(!/パスワード: |password":/i.test(html));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないと 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
