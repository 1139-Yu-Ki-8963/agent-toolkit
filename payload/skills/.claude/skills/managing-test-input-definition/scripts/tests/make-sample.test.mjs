#!/usr/bin/env node
// 目的: make-sample.mjs が、2 回流して同じ中身の見本を書くかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト、assets のファイル、references の形のファイル、.tools/node_modules の Ajv
// 書くもの: 一時フォルダだけ
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
test('見本は 3 ファイルで、毎回同じ', { skip: AJV_SKIP }, () => {
  const read = () => {
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sample-'));
    execFileSync('node', [script, dir]);
    // フォルダを読む順は決まっていないので、2 回の結果を比べられるように名前の順にそろえる
    const out = fs.readdirSync(dir).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  };
  const first = read();
  assert.equal(first.length, 3);
  assert.deepEqual(read(), first);
});

test('見本のフォルダに中身の違う定義があると、消さずに終える', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sample-'));
  try {
    fs.writeFileSync(path.join(dir, '入力の定義.json'), '本物の定義');
    assert.equal(spawnSync('node', [script, dir]).status, 1);
    assert.deepEqual(fs.readdirSync(dir), ['入力の定義.json']);
    assert.equal(fs.readFileSync(path.join(dir, '入力の定義.json'), 'utf8'), '本物の定義');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
