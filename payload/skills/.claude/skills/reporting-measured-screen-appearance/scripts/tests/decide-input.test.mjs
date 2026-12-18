#!/usr/bin/env node
// 目的: decide-input.mjs の、依頼の文面からの画面のパスの取り出し(パス、URL、実在するフォルダを除く、重複を除く)、アプリのリポジトリの決め方、結果のフォルダの名前(同じ名前があるときは 1 分進める)、引数の誤りでの終了コード 2 を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../decide-input.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, pathsInRequest } from '../decide-input.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-input-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('画面のパスと URL のパスを取り、実在するフォルダはアプリのリポジトリにする', () => {
  const r = pathsInRequest(`${tmp} の /app/orders/search と http://localhost:3000/admin/users?x=1 と /app/orders/search を測って。`);
  assert.equal(r.folder, tmp);
  assert.deepEqual(r.screens, ['/admin/users', '/app/orders/search']);
  assert.deepEqual(pathsInRequest('画面を測って').screens, []);
});

test('結果のフォルダは、日時の名前とし、同じ名前のフォルダがあるときは 1 分進める', () => {
  fs.mkdirSync(path.join(tmp, 'design-inventory-results', '2026-01-02-0304'), { recursive: true });
  const a = decide(tmp, `${tmp} の /x を測って`, '2026-01-02T03:04');
  assert.equal(a.結果のフォルダ, `${tmp}/design-inventory-results/2026-01-02-0305`);
  assert.equal(a.開始日時, '2026-01-02T03:05:00');
  assert.deepEqual(a.画面のパス, ['/x']);
  assert.equal(decide(tmp, '/x を測って', '2026-02-02T03:04').アプリのリポジトリ.length > 0, true);
});

test('引数が足りないときは、終了コード 2 で理由を標準エラーに出す', () => {
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'decide-input.mjs'), tmp], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /理由: /);
  const ok = spawnSync(process.execPath, [path.join(HERE, '..', 'decide-input.mjs'), tmp, '/x を測って'], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout).画面のパス, ['/x']);
});
