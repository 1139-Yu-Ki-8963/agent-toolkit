#!/usr/bin/env node
// 目的: check-written.mjs が、下書きと同じとき 0、ないか中身が違うファイルがあるとき 1、下書きが 0 件のとき 5 で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/check-written.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written.mjs');

// 下書きと、プロジェクトの今のファイルを持つフォルダを作り、スクリプトを実行する
function run(t, draft, now) {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'cd-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  for (const [dir, files] of [['draft', draft], ['project', now]]) {
    fs.mkdirSync(path.join(d, dir));
    for (const [n, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, dir, n)), { recursive: true }); fs.writeFileSync(path.join(d, dir, n), b); }
  }
  return spawnSync(process.execPath, [SCRIPT, path.join(d, 'draft'), path.join(d, 'project')], { encoding: 'utf8' });
}

test('すべてのファイルが下書きと同じとき、終了コード 0 で何も出さない', (t) => {
  const r = run(t, { '.x/a.json': '1' }, { '.x/a.json': '1' });
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '');
});

test('ないファイルと中身が違うファイルを、理由の行に並べ、終了コード 1 で終わる', (t) => {
  const r = run(t, { 'a.json': '1', 'b.json': '2' }, { 'b.json': '2 ' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 書いたファイルが下書きと違う\(.*a\.json、.*b\.json\)。\nユーザーが次にすること: /);
});

test('下書きが 0 件のとき、終了コード 5 で終わる', (t) => {
  assert.equal(run(t, {}, {}).status, 5);
});
