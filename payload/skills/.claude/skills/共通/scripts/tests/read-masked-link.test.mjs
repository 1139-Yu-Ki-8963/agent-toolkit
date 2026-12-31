#!/usr/bin/env node
// 目的: read-masked.mjs が、リンクを通ったパスで直接実行しても、実体のパスで実行したときと同じ結果を返すことと、実行中のスクリプトのパスが実在しないときの import で止まらないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/read-masked.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-masked-link-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, a, { encoding: 'utf8', cwd: tmp });

test('リンクを通ったパスで直接実行しても、何もせずに終わらず、実体のパスと同じ終了コード 2 と標準エラーを返す', () => {
  const link = path.join(tmp, 'scripts');
  fs.symlinkSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), link, 'junction');
  const real = run(script);
  const linked = run(path.join(link, 'read-masked.mjs'));
  assert.equal(real.status, 2, real.stderr);
  assert.equal(linked.status, 2, linked.stderr);
  assert.notEqual(linked.stderr, '');
  assert.equal(linked.stderr, real.stderr);
});

test('実行中のスクリプトのパスが実在しないときは、import だけを行い、止まらない', () => {
  const code = `process.argv[1] = ${JSON.stringify(path.join(tmp, 'ない.mjs'))}; await import(${JSON.stringify(pathToFileURL(script).href)}); console.log('読めた');`;
  const r = run('--input-type=module', '-e', code);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '読めた\n');
});
