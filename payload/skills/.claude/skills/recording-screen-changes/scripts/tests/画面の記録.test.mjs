#!/usr/bin/env node
// 目的: 画面の記録.mjs の動作の呼び分けを、正しい入力と壊れた入力で実際に動かして確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../画面の記録.mjs、環境変数 RSC_TOOLS か SKILL_DATA_CHECK_TOOLS の node_modules
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../画面の記録.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-dispatch-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 写真を扱うパッケージは、スキルの .tools がない作業フォルダでは、共有の置き場(SKILL_DATA_CHECK_TOOLS)を使う
const tools = process.env.RSC_TOOLS || process.env.SKILL_DATA_CHECK_TOOLS;
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...(tools ? { RSC_TOOLS: tools } : {}) } });

test('make-sample は、見本のレポートを書く', () => {
  const out = path.join(tmp, '見本');
  const r = run('make-sample', out);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(out, '作業の前後のレポート.html')));
});

test('record-screens に引数がないと、終了コード 2 で止まる', () => {
  const r = run('record-screens');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--request か --tmp がない/);
});

test('知らない動作の名前は、終了コード 2 で止まる', () => {
  const r = run('nanika');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /動作の名前/);
});
