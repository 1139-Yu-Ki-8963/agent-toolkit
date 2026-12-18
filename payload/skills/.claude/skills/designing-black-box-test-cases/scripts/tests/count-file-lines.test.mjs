#!/usr/bin/env node
// 目的: count-file-lines.mjs が、最後の改行を行に数えず、空のファイルを 0 にし、読めないファイルと引数の誤りで 0 でない終了コードで終わるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../count-file-lines.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'count-file-lines.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'count-lines-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const write = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };

test('最後の改行を行に数えない', () => {
  assert.equal(run(write('a.txt', 'あ\nい\n')).stdout.trim(), '2');
  assert.equal(run(write('b.txt', 'あ\nい')).stdout.trim(), '2');
});
test('空のファイルは 0 行', () => {
  assert.equal(run(write('c.txt', '')).stdout.trim(), '0');
});
test('読めないファイルは終了コード 1 で、理由とユーザーが次にすることを出す', () => {
  const r = run(path.join(tmp, 'ない.txt'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});
test('引数がないときは終了コード 2', () => {
  assert.equal(run().status, 2);
});
