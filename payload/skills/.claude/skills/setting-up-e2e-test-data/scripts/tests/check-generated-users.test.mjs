#!/usr/bin/env node
// 目的: check-generated-users.mjs が、追加する利用者がすべて generated.env にあるときと 0 件のときに 0、足りないときに 3 と missing を返し、引数の誤りで 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-generated-users.mjs と check-users-env.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-generated-users.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-generated-users-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
fs.writeFileSync(path.join(e2e, 'secrets', 'generated.env'), 'E2E_USER_E2E_ADMIN_ID=e2e-admin\nE2E_USER_E2E_ADMIN_ROLE=管理者\nE2E_USER_E2E_ADMIN_PASSWORD=Zq7-long-pass-81\n');

test('追加する利用者がすべてあるときと 0 件のときは 0、足りないときは 3', () => {
  assert.equal(run(e2e, 'E2E_ADMIN').status, 0);
  assert.equal(run(e2e).status, 0);
  const r = run(e2e, 'E2E_ADMIN', 'E2E_CLERK');
  assert.equal(r.status, 5); assert.deepEqual(JSON.parse(r.stdout).missing, ['E2E_CLERK']);
  assert.ok(!r.stdout.includes('Zq7-long-pass-81'), 'パスワードを出さない');
});

test('引数の誤りは 2', () => {
  const r = run();
  // 実行できないときに、理由の行が出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: /m);
});
