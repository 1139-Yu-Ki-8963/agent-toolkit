#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 check-prep-passwords が、パスワードの値がどこにもないときに 0、generated.env の利用者のパスワードがテストの題名にあるときに 1 と違反の行、users.env の利用者のパスワードのときに 6 と理由の行、準備情報がないときに 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の決まり/順に動かす.json、決まり/まとめ.sql/check-prep-passwords.sql、shared/順に動かす.mjs、準備の検査/まとめ.sql/passwords.sql、決まり/まとめ.sql/check-users-env.sql、assets/準備情報.json(架空の準備情報)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '順に動かす.mjs');
const sample = path.join(here, '..', '..', 'assets', '準備情報.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-prep-passwords-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, 'check-prep-passwords', ...a], { encoding: 'utf8' });
const PW = 'Qv83-unusual-word-47';
let k = 0;
const setup = (file) => {
  const e2e = path.join(tmp, `c${k++}`, 'e2e');
  fs.mkdirSync(path.join(e2e, 'info'), { recursive: true }); fs.mkdirSync(path.join(e2e, 'secrets')); fs.mkdirSync(path.join(e2e, 'lib'));
  fs.copyFileSync(sample, path.join(e2e, 'info', '準備情報.json'));
  fs.writeFileSync(path.join(e2e, 'secrets', file), `E2E_USER_E2E_ADMIN_ID=e2e-admin\nE2E_USER_E2E_ADMIN_ROLE=管理者\nE2E_USER_E2E_ADMIN_PASSWORD=${PW}\n`);
  return e2e;
};

test('パスワードの値がどこにもないときは 0', () => {
  assert.equal(run(setup('generated.env')).status, 0);
});

test('generated.env の利用者のパスワードがテストの題名にあるときは 1 で、当たった字を出さない', () => {
  const e2e = setup('generated.env');
  fs.writeFileSync(path.join(e2e, 'lib', 'a.e2e.ts'), `test('題名 ${PW}', async () => {});\n`);
  const r = run(e2e);
  // どの利用者の変数のパスワードかが出ることを確かめるため
  assert.equal(r.status, 1, r.stderr); assert.match(r.stdout, /パスワードの変数 E2E_USER_E2E_ADMIN_PASSWORD/); assert.ok(!r.stdout.includes(PW));
});

test('users.env の利用者のパスワードのときは 6 で理由の行を出し、準備情報がないときは 2', () => {
  const e2e = setup('users.env');
  fs.writeFileSync(path.join(e2e, 'lib', 'a.e2e.ts'), `test('題名 ${PW}', async () => {});\n`);
  let r = run(e2e);
  // 理由の行が、利用者の名前を指すことを確かめるため
  assert.equal(r.status, 6, r.stderr); assert.match(r.stderr, /^理由: users.env の利用者 E2E_ADMIN のパスワードが/m);
  fs.rmSync(path.join(e2e, 'info', '準備情報.json'));
  r = run(e2e);
  // 確かめを実行できないという理由の行が出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: パスワードの確かめを実行できない/m);
  assert.equal(run().status, 2);
});
