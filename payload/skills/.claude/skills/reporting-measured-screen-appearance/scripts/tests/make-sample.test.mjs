#!/usr/bin/env node
// 目的: make-sample.mjs が、同じ入力からいつも同じ報告の HTML を見本のフォルダに書くこと(写真を HTML の中に入れ、外のファイルを読まない)と、引数の誤りでの終了コード 2 を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'make-sample.mjs'), ...a], { encoding: 'utf8' });
const NAME = '画面の見た目の現状調査結果.html';

test('2 回流しても同じ中身で、写真を data URI で持ち、外のファイルを読まない', { skip: AJV_SKIP }, () => {
  assert.equal(run(path.join(tmp, 'a')).status, 0);
  assert.equal(run(path.join(tmp, 'b')).status, 0);
  const a = fs.readFileSync(path.join(tmp, 'a', NAME), 'utf8');
  assert.equal(a, fs.readFileSync(path.join(tmp, 'b', NAME), 'utf8'));
  assert.match(a, /src="data:image\/png;base64,/);
  assert.ok(!/(?:href|src)="(?!data:|#)[^"]+"/.test(a));
  assert.match(a, /画面を開いて測った画面/);
  assert.match(a, /画面で測った\(外の css\)/);
  assert.match(a, /<h4>ボタン/);
});

test('引数が足りないときは、終了コード 2 で理由を標準エラーに出す', () => {
  const r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /理由: /);
});
