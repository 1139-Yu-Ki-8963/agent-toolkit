#!/usr/bin/env node
// 目的: test-data.mjs の入口が、合う呼び出しでは動作を行い、知らない動作と JSON でない入力では終了コード 2 と理由の行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-data.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validCases } from './fixtures-json.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('test-data.mjs の入口: 合う呼び出しと壊れた呼び出し', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-data-'));
  try {
    const app = path.join(tmp, 'app');
    fs.mkdirSync(app);
    assert.equal(spawnSync('git', ['init', '-q', '--template=', app]).status, 0);
    const table = '| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | なし | 1. 押す。 2. 見る。 | 2. 出る。 |\n';
    const cases = validCases(table, '結合');
    cases.テストベース = ['a.md'];
    const good = path.join(tmp, 'ok.json');
    fs.writeFileSync(good, JSON.stringify(cases));
    const ok = run('inspect', good, app);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(ok.stdout).工程, '結合');

    const broken = path.join(tmp, 'broken.json');
    fs.writeFileSync(broken, '{');
    const bad = run('inspect', broken, app);
    assert.equal(bad.status, 2, bad.stderr);
    assert.match(bad.stderr, /^理由: /m);

    const unknown = run('unknown');
    assert.equal(unknown.status, 2);
    assert.match(unknown.stderr, /動作の名前が違う/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
