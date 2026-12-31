#!/usr/bin/env node
// 目的: 仕様台帳.mjs の動作の呼び分けを、正しい入力と壊れた入力で実際に動かして確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../仕様台帳.mjs、../../../共通/scripts/台帳の部品.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_READING, addRun, createLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { tmpDir } from './ledger-fixture.mjs';

const script = fileURLToPath(new URL('../仕様台帳.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('今の回がある spec.db では、番号を振った件数の JSON を出す', () => {
  const dir = tmpDir('dispatch-ok-');
  const db = createLedger(path.join(dir, 'spec.db'));
  addRun(db, JSON.stringify(DEFAULT_READING));
  db.close();
  const r = run('assign-spec-numbers', dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(typeof JSON.parse(r.stdout), 'object');
});

test('spec.db がないフォルダは、終了コード 1 で止まる', () => {
  const r = run('assign-spec-numbers', tmpDir('dispatch-none-'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});

test('引数がないと、終了コード 2 で止まる', () => {
  const r = run('assign-spec-numbers');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /引数が/);
});
