#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-masked が、コマンドの出力の秘密の値を伏せて出し、コマンドの終了コードで終わり、起動できないコマンドと足りない引数で 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の e2eを動かす.mjs の行 run-masked と read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-masked-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
const run = (...a) => spawnSync(process.execPath, [script, table, 'run-masked', ...a], { encoding: 'utf8' });

test('コマンドの出力の接続の URL の値を伏せ、終了コード 0 で終わる', () => {
  const r = run(e2e, process.execPath, '-e', `console.log('URL ${['postgresql', '//admin', 'Sup3rSecretPw@127.0.0.1', '5432/db'].join(':')}')`);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('Sup3rSecretPw'), r.stdout);
});

test('コマンドの終了コードが 0 でないときは、その終了コードで終わる', () => {
  const r = run(e2e, process.execPath, '-e', 'process.exit(5)');
  assert.equal(r.status, 5);
});

test('起動できないコマンドと、足りない引数は 2 で、理由の行を出す', () => {
  const r = run(e2e, path.join(tmp, 'ないコマンド'));
  assert.equal(r.status, 2);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // 「ユーザーが次にすること: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run(e2e).status, 2);
});
