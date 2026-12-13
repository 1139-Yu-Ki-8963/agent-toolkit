#!/usr/bin/env node
// 目的: find-latest-zip.mjs が、ページの dads-markdown-<8 桁の日付>.zip の名前のうち日付の最も新しい名前を出し、名前がないページと読めないページで名前を出さないことを、ネットワークを使わずに確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-latest-zip.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { latestZipName, findLatest } from '../find-latest-zip.mjs';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-latest-zip.mjs');

test('日付の最も新しい名前を出す', () => {
  assert.equal(latestZipName('<a href="x/dads-markdown-20261127.zip">a</a> dads-markdown-20250101.zip dads-markdown-20261201.zip'), 'dads-markdown-20261201.zip');
});

test('名前がないページは null', () => {
  assert.equal(latestZipName('<p>なし</p>'), null);
});

test('読めないページは null(fetch を差し替えて、ネットワークを使わない)', async () => {
  assert.equal(await findLatest('https://example.com/resources/', async () => ({ ok: false, text: async () => '' })), null);
  assert.equal(await findLatest('https://example.com/resources/', async () => ({ ok: true, text: async () => 'dads-markdown-20261127.zip' })), 'dads-markdown-20261127.zip');
});

test('引数がないときは終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [S], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});
