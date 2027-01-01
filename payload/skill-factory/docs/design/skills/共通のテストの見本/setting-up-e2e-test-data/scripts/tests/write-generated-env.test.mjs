#!/usr/bin/env node
// 目的: test-data.mjs の generated-env が、ない <名前> の利用者の 3 行を乱数のパスワードで追加し、値を出さず、users.env にある <名前> を断ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-data.mjs の generated-env
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const inspectSecrets = (dir, cases) => judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/まとめ.sql/check-users-env.sql'), inputs: { 見る: { 値: 'すべて' }, e2e: { 値: dir }, ...(cases ? { 元: { 値: cases } } : {}) } }).出す物.利用者の結果;
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'generated-env-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const e2e = () => { const d = path.join(tmp, `app-${n++}`, 'e2e'); fs.mkdirSync(d, { recursive: true }); return d; };
const run = (...a) => spawnSync(process.execPath, [script, 'generated-env', ...a], { encoding: 'utf8' });
const file = (dir) => path.join(dir, 'secrets', 'generated.env');

test('追加する利用者ごとに 3 行を書き、ID は e2e- で始まり、パスワードは乱数で、値を出力に出さない', () => {
  const dir = e2e();
  const r = run(dir, 'E2E_ADMIN', '管理者', 'E2E_STORE_NORTH', '北店の店員');
  assert.equal(r.status, 0, r.stdout);
  // 2 人の利用者を書いたことを確かめるため
  assert.match(r.stdout, /書いた利用者の数: 2/);
  const env = parseEnv(fs.readFileSync(file(dir), 'utf8'));
  assert.deepEqual([env.E2E_USER_E2E_ADMIN_ID, env.E2E_USER_E2E_ADMIN_ROLE, env.E2E_USER_E2E_STORE_NORTH_ID, env.E2E_USER_E2E_STORE_NORTH_ROLE], ['e2e-admin', '管理者', 'e2e-store-north', '北店の店員']);
  // パスワードが、E2e- と 12 バイトの乱数の base64url の 16 字の形であることを確かめるため
  assert.match(env.E2E_USER_E2E_ADMIN_PASSWORD, /^E2e-[A-Za-z0-9_-]{16}$/);
  assert.notEqual(env.E2E_USER_E2E_ADMIN_PASSWORD, env.E2E_USER_E2E_STORE_NORTH_PASSWORD);
  assert.ok(!r.stdout.includes(env.E2E_USER_E2E_ADMIN_PASSWORD));
  assert.equal(fs.statSync(file(dir)).mode & 0o777, 0o600);
  assert.deepEqual(inspectSecrets(dir).problems, [], '書いた 3 行は、check-users-env の形の確かめを通る');
});

test('すでにある <名前> は書き直さず、空白を持つ呼び名は引用符で囲む', () => {
  const dir = e2e();
  run(dir, 'E2E_ADMIN', '管理者');
  const before = fs.readFileSync(file(dir), 'utf8');
  const r = run(dir, 'E2E_ADMIN', '管理者', 'E2E_GUEST', 'ゲスト 利用者');
  // 前からある利用者を書き直さずに、新しい利用者だけを書いたことを確かめるため
  assert.ok(r.status === 0 && /書いた利用者の数: 1/.test(r.stdout) && /前からあった利用者の数: 1/.test(r.stdout), r.stdout);
  const text = fs.readFileSync(file(dir), 'utf8');
  assert.ok(text.startsWith(before));
  assert.equal(parseEnv(text).E2E_USER_E2E_GUEST_ROLE, 'ゲスト 利用者');
});

test('users.env にある <名前> を渡したときは、どの行も書かずに終了コード 2', () => {
  const dir = e2e();
  fs.mkdirSync(path.join(dir, 'secrets'));
  fs.writeFileSync(path.join(dir, 'secrets', 'users.env'), 'E2E_USER_E2E_ADMIN_ID=Fake-x\nE2E_USER_E2E_ADMIN_ROLE=管理者\nE2E_USER_E2E_ADMIN_PASSWORD=Fake-pw01\n');
  const r = run(dir, 'E2E_GUEST', 'ゲスト', 'E2E_ADMIN', '管理者');
  // users.env にある <名前> を追加せず、値の字 Fake- を出さないことを確かめるため
  assert.ok(r.status === 2 && /users\.env にある <名前> は追加しない: E2E_ADMIN。直し方: /.test(r.stderr) && r.stdout === '' && !/Fake-/.test(r.stderr), r.stderr);
  assert.ok(!fs.existsSync(file(dir)));
});

test('呼び出しの誤りは、引数の字を出さずに終了コード 2', () => {
  const dir = e2e();
  for (const a of [[], [dir], [dir, 'E2E_ADMIN'], [dir, 'ADMIN', '管理者'], [dir, 'E2E_admin', '管理者'], [dir, 'E2E_ADMIN', '']]) assert.equal(run(...a).status, 2, a.join(' '));
  const r = run(dir, 'E2E_ADMIN', 'PASSWORD=Fake-pw99');
  // 呼び出しの誤りで直し方が出て、渡した値がどの出力にも出ないことを確かめるため
  assert.ok(r.status === 2 && !(r.stdout + r.stderr).includes('Fake-pw99') && /直し方: /.test(r.stderr) && r.stdout === '', r.stderr);
  assert.ok(!fs.existsSync(file(dir)));
});
