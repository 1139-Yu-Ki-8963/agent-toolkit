#!/usr/bin/env node
// 目的: login-with-existing-user.mjs が、ログインの応答が成功で 0、成功でないか応答がないか利用者がいないときに 1、users.env がないときと引数の誤りで 2 になり、パスワードの字を出さないかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の login-with-existing-user.mjs と check-users-env.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。127.0.0.1 の空いたポートで待ち受ける試しのサーバー(終わる前に止める)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'login-with-existing-user.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'login-with-existing-user-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const runSync = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 試しのサーバーと同じプロセスで待つので、子のプロセスは非同期で動かす
const run = (...a) => new Promise((resolve) => {
  const c = spawn(process.execPath, [script, ...a]);
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.on('close', (status) => resolve({ status, stdout: out }));
});
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_STAFF_ID=staff\nE2E_USER_STAFF_ROLE=店員\nE2E_USER_STAFF_PASSWORD=pw-secret-1\n');

test('ログインの応答で 0 か 1 になり、パスワードの字を出さない', async (t) => {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const j = JSON.parse(body);
      res.statusCode = j.username === 'staff' && j.password === 'pw-secret-1' ? 200 : 401;
      res.end();
    });
  });
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  } catch {
    t.skip('127.0.0.1 で待ち受けられない環境');
    return;
  }
  const url = `http://127.0.0.1:${server.address().port}/login`;
  const ok = await run(e2e, 'STAFF', url, 'username', 'password');
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout.trim(), '200');
  assert.ok(!ok.stdout.includes('pw-secret-1'));
  assert.equal((await run(e2e, 'STAFF', url, 'user', 'password')).status, 1);
  assert.equal((await run(e2e, 'NOBODY', url, 'username', 'password')).status, 1);
  server.close();
});

test('応答がないときは 1', () => {
  assert.equal(runSync(e2e, 'STAFF', 'http://127.0.0.1:1/login', 'username', 'password').status, 1);
});

test('users.env がないときと引数の誤りは 2 で、理由を出す', () => {
  const r = runSync(path.join(tmp, 'ない'), 'STAFF', 'http://127.0.0.1:1/', 'u', 'p');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: /m);
  assert.equal(runSync(e2e).status, 2);
});
