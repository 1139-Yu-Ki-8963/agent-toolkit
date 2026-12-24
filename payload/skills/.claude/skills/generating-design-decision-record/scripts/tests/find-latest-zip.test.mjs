#!/usr/bin/env node
// 目的: find-latest-zip.mjs が、架空の雛形の行の ZIP の名前の形で、ページの名前のうち版の最も新しい名前を出し、名前がないページと読めないページで名前を出さず、雛形の一覧にない URL を呼び出しの誤りにすることを、ネットワークを使わずに確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-latest-zip.mjs と、assets/雛形の一覧.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { latestZipName, findLatest } from '../find-latest-zip.mjs';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-latest-zip.mjs');
const ROW = { 'ZIP の名前の形': 'sample-ds-\\d{8}\\.zip' };

test('版の最も新しい名前を出し、形に合わない名前は数えない', () => {
  assert.equal(latestZipName('<a href="x/sample-ds-20261127.zip">a</a> sample-ds-20250101.zip sample-ds-20261201.zip other-29991231.zip', ROW), 'sample-ds-20261201.zip');
});

test('名前がないページは null', () => {
  assert.equal(latestZipName('<p>なし</p>', ROW), null);
});

test('読めないページは null(fetch を差し替えて、ネットワークを使わない)', async () => {
  assert.equal(await findLatest('https://example.com/resources/', ROW, async () => ({ ok: false, text: async () => '' })), null);
  assert.equal(await findLatest('https://example.com/resources/', ROW, async () => ({ ok: true, text: async () => 'sample-ds-20261127.zip' })), 'sample-ds-20261127.zip');
});

test('引数がないときと、雛形の一覧にない URL のときは、終了コード 2 と中止の 2 行', () => {
  for (const args of [[], ['https://example.com/none/']]) {
    const r = spawnSync(process.execPath, [S, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  }
});

test('リンク越しに実行しても、引数を確かめて動く', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-latest-zip-'));
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.symlinkSync(path.dirname(S), path.join(dir, 'link'));
  const r = spawnSync(process.execPath, [path.join(dir, 'link', path.basename(S))], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: リソースのページの URL が渡されていない。/);
});
