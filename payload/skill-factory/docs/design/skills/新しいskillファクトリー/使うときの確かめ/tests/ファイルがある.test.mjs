#!/usr/bin/env node
// 目的: ファイルがある.sql の確かめが、ファイルがあるときに 0、ないときに 1、引数がないときに 2 で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 確かめる.mjs と ファイルがある.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const shared = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-file-exists-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(shared, '確かめる.mjs'), path.join(shared, 'ファイルがある.sql'), ...a.map((f) => `ファイル:=${f}`)], { encoding: 'utf8' });

test('ある、ない、引数なしで、0、1、2 になる', () => {
  const file = path.join(tmp, 'users.env');
  fs.writeFileSync(file, 'x\n');
  assert.equal(run(file).status, 0);
  assert.equal(run(path.join(tmp, 'generated.env')).status, 1);
  assert.equal(run().status, 2);
});
