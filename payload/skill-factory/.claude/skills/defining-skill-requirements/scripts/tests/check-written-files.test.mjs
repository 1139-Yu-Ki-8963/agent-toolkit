#!/usr/bin/env node
// 目的: check-written-files.mjs が、書く中身/ の下のすべてのファイルと出力先のフォルダの同じ相対パスのファイルが 1 字も違わないときに 0、違うか、ないときに 1、書く中身が 0 件のときに 0、書く中身/ がないときに 1、引数の誤りで 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-written-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written-files.mjs');
const withTmp = (fn) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-'));
  try { fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

test('全件が 1 字も違わないときは 0、末尾の改行が欠けたときと、ないときは 1', () => withTmp((tmp) => {
  const src = path.join(tmp, '書く中身');
  const out = path.join(tmp, 'out');
  put(path.join(src, '要件定義書.md'), '# 要件定義書\n');
  put(path.join(src, 'テストの見本', 'a.csv'), 'x,y\n');
  put(path.join(out, '要件定義書.md'), '# 要件定義書\n');
  put(path.join(out, 'テストの見本', 'a.csv'), 'x,y\n');
  const ok = spawnSync(process.execPath, [script, src, out, '5-5'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  put(path.join(out, '要件定義書.md'), '# 要件定義書');
  const bad = spawnSync(process.execPath, [script, src, out, '5-5'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: step 5-5 .*要件定義書\.md.*\nユーザーが次にすること: /);
  fs.rmSync(path.join(out, 'テストの見本', 'a.csv'));
  put(path.join(out, '要件定義書.md'), '# 要件定義書\n');
  assert.equal(spawnSync(process.execPath, [script, src, out, '5-5']).status, 1);
}));

test('書く中身が 0 件のときは 0、書く中身/ がないときは 1、引数の誤りは 2', () => withTmp((tmp) => {
  fs.mkdirSync(path.join(tmp, '書く中身'));
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, '書く中身'), path.join(tmp, 'out'), '9-13']).status, 0);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), path.join(tmp, 'out'), '9-13']).status, 1);
  assert.equal(spawnSync(process.execPath, [script, 'a']).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, '書く中身'), path.join(tmp, 'out'), '1-1']).status, 2, 'この確かめをしない step の番号は受けない');
}));
