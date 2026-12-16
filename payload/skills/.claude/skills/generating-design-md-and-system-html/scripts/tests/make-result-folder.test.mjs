#!/usr/bin/env node
// 目的: make-result-folder.mjs が、結果のフォルダと `*` の 1 行の .gitignore を作り、引数の誤りのときに終了コード 2 と中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-result-folder.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-result-folder.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-make-result-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('結果のフォルダと .gitignore を作る', () => {
  const dir = path.join(D, 'a', 'design-decision-results', '2026-12-04-1030');
  const r = spawnSync(process.execPath, [S, dir], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), '*\n');
});

test('引数がないときは終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [S], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});
