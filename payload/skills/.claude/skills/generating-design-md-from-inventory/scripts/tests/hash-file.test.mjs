#!/usr/bin/env node
// 目的: hash-file.mjs が、ファイルのバイトの sha256 を 16 進で出し、読めないファイルで終了コード 2 と中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の hash-file.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hash-file.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-hash-file-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('ファイルのバイトの sha256 を出す', () => {
  const f = path.join(D, 'dads-markdown-20261127.zip');
  fs.writeFileSync(f, Buffer.from([0, 1, 2, 255]));
  const r = spawnSync(process.execPath, [S, f], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), crypto.createHash('sha256').update(Buffer.from([0, 1, 2, 255])).digest('hex'));
});

test('読めないファイルは終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [S, path.join(D, 'none.zip')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: ZIP のファイル .* を読めない.*\nユーザーが次にすること: /);
});
