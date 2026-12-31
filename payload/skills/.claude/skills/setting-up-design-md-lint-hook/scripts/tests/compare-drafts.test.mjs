#!/usr/bin/env node
// 目的: 決まり/compare-drafts.sql が、書くファイル、上書きするファイル、中身が同じファイルを分け、それぞれの終了コードで終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/決まり/compare-drafts.sql、../共通/scripts/shared/書き出す.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');

// 下書きと、プロジェクトの今のファイルを持つフォルダを作り、スクリプトを実行する
function run(t, draft, now) {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'cd-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  for (const [dir, files] of [['draft', draft], ['project', now]]) {
    fs.mkdirSync(path.join(d, dir));
    for (const [n, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, dir, n)), { recursive: true }); fs.writeFileSync(path.join(d, dir, n), b); }
  }
  return spawnSync(process.execPath, [SCRIPT, '決まり/compare-drafts.sql', '下書き:=' + path.join(d, 'draft'), '先:=' + path.join(d, 'project')], { encoding: 'utf8' });
}

test('新しいファイルだけのとき、終了コード 0 で書く一覧に入れる', { skip: AJV_SKIP }, (t) => {
  const r = run(t, { '.claude/settings.json': 'a' }, { 'other.txt': 'x' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.書く一覧.map((x) => x.既にあるか), [false]);
  assert.ok(j.書く一覧[0].書く先.endsWith('project/.claude/settings.json'));
});

test('中身が違う既存のファイルがあるとき、終了コード 4 で上書きするファイルに入れ、同じ中身のファイルを変更なしに入れる', { skip: AJV_SKIP }, (t) => {
  const r = run(t, { 'a.json': '1', 'b.json': '2' }, { 'a.json': '1', 'b.json': '3' });
  assert.equal(r.status, 4);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.上書きするファイル, ['b.json']);
  assert.deepEqual(j.変更なし, ['a.json']);
  assert.equal(j.書く一覧.length, 1);
});

test('すべて同じ中身のとき 3、下書きが 0 件のとき 5 で終わる', { skip: AJV_SKIP }, (t) => {
  assert.equal(run(t, { 'a.json': '1' }, { 'a.json': '1' }).status, 3);
  assert.equal(run(t, {}, {}).status, 5);
});
