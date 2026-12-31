#!/usr/bin/env node
// 目的: test-env.mjs の login が、ログインできたときに 0、できなかったか応答がないか利用者がいないときに 1、users.env がないときと引数の誤りで 2 になり、出力が 3 行で、パスワードの字を出さないかを確かめる。ログインの画面の URL があるときは、フォームの隠し項目と Cookie を付けて送り、転送を追うかも確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-env.mjs の login と 決まり/まとめ.sql/check-users-env.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。127.0.0.1 の空いたポートで待ち受ける試しのサーバー(終わる前に止める)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'test-env.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'login-with-existing-user-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const runSync = (...a) => spawnSync(process.execPath, [script, 'login', ...a], { encoding: 'utf8' });
// 試しのサーバーと同じプロセスで待つので、子のプロセスは非同期で動かす
const run = (...a) => new Promise((resolve) => {
  const c = spawn(process.execPath, [script, 'login', ...a]);
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.on('close', (status) => resolve({ status, stdout: out }));
});
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_STAFF_ID=staff\nE2E_USER_STAFF_ROLE=店員\nE2E_USER_STAFF_PASSWORD=pw-secret-1\nE2E_USER_BAD_ID=bad\nE2E_USER_BAD_ROLE=店員\nE2E_USER_BAD_PASSWORD=wrong\n');

// 不合格で途中の assert が投げても、試しのサーバーが残ってテストが終わらなくならないよう、終わりにすべて止める
const servers = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
const listen = async (t, handler) => {
  const server = http.createServer(handler);
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  } catch {
    t.skip('127.0.0.1 で待ち受けられない環境');
    return null;
  }
  servers.push(server);
  return server;
};
const readBody = (req, cb) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => cb(body));
};
const lines = (r) => r.stdout.trim().split('\n');

test('ログインの画面の URL が「なし」のときは JSON で送り、2xx で 0、そうでなければ 1。出力は 3 行で、パスワードの字を出さない', async (t) => {
  const server = await listen(t, (req, res) => readBody(req, (body) => {
    const j = JSON.parse(body);
    res.statusCode = j.username === 'staff' && j.password === 'pw-secret-1' ? 200 : 401;
    res.end();
  }));
  if (!server) return;
  const url = `http://127.0.0.1:${server.address().port}/login`;
  const ok = await run(e2e, 'STAFF', url, 'username', 'password', 'なし');
  assert.equal(ok.status, 0);
  assert.deepEqual(lines(ok), ['200', '形: JSON', 'ログイン: できた']);
  assert.ok(!ok.stdout.includes('pw-secret-1'));
  const ng = await run(e2e, 'STAFF', url, 'user', 'password', 'なし');
  assert.equal(ng.status, 1);
  assert.deepEqual(lines(ng), ['401', '形: JSON', 'ログイン: できなかった']);
  const none = await run(e2e, 'NOBODY', url, 'username', 'password', 'なし');
  assert.equal(none.status, 1);
  assert.equal(lines(none)[0], '応答なし');
  server.close();
});

test('ログインの画面にフォームがないときは JSON で送る', async (t) => {
  const server = await listen(t, (req, res) => readBody(req, (body) => {
    if (req.method === 'GET') { res.setHeader('content-type', 'text/html'); res.end('<html><body>app</body></html>'); return; }
    res.statusCode = JSON.parse(body).password === 'pw-secret-1' ? 204 : 401;
    res.end();
  }));
  if (!server) return;
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await run(e2e, 'STAFF', `${base}/api/login`, 'username', 'password', `${base}/login`);
  assert.equal(r.status, 0);
  assert.deepEqual(lines(r), ['204', '形: JSON', 'ログイン: できた']);
  server.close();
});

test('パスワードの欄のフォームがあるときは、隠し項目と Cookie を付けて x-www-form-urlencoded で送り、転送を追う', async (t) => {
  let posted = null;
  const server = await listen(t, (req, res) => readBody(req, (body) => {
    const cookie = req.headers.cookie ?? '';
    if (req.method === 'GET' && req.url === '/login') {
      res.setHeader('set-cookie', 'SID=abc; Path=/');
      res.setHeader('content-type', 'text/html');
      res.end('<form action="/session" method="post"><input type="hidden" name="token" value="t&amp;1"><input name="username"><input type="password" name="password"></form>');
      return;
    }
    if (req.method === 'POST' && req.url === '/session') {
      posted = { type: req.headers['content-type'], params: new URLSearchParams(body) };
      const good = cookie.includes('SID=abc') && posted.params.get('token') === 't&1' && posted.params.get('password') === 'pw-secret-1';
      res.statusCode = 302;
      res.setHeader('location', good ? '/home' : '/login');
      res.end();
      return;
    }
    if (req.url === '/home') { res.setHeader('content-type', 'text/html'); res.end('<h1>home</h1>'); return; }
    res.statusCode = 404;
    res.end();
  }));
  if (!server) return;
  const base = `http://127.0.0.1:${server.address().port}`;
  const ok = await run(e2e, 'STAFF', `${base}/session`, 'username', 'password', `${base}/login`);
  assert.equal(posted.type, 'application/x-www-form-urlencoded');
  assert.equal(posted.params.get('token'), 't&1');
  assert.equal(posted.params.get('username'), 'staff');
  assert.equal(ok.status, 0);
  assert.deepEqual(lines(ok), ['302', '形: フォーム', 'ログイン: できた']);
  assert.ok(!ok.stdout.includes('pw-secret-1'));
  // パスワードが違うと、ログインの画面(パスワードの欄のフォーム)へ戻されるので、できなかった
  const ng = await run(e2e, 'BAD', `${base}/session`, 'username', 'password', `${base}/login`);
  assert.equal(ng.status, 1);
  assert.deepEqual(lines(ng), ['302', '形: フォーム', 'ログイン: できなかった']);
  server.close();
});

test('送った値が合わず、ログインの画面が 200 でもう一度返るときは、200 を出してログインできなかったとする', async (t) => {
  const page = '<form action="/session" method="post"><input type="hidden" name="token" value="t&amp;1"><input name="username"><input type="password" name="password"></form>';
  const server = await listen(t, (req, res) => readBody(req, (body) => {
    if (req.method === 'GET' && req.url === '/login') { res.setHeader('set-cookie', 'SID=abc; Path=/'); res.setHeader('content-type', 'text/html'); res.end(page); return; }
    if (req.method === 'POST' && req.url === '/session') {
      const good = (req.headers.cookie ?? '').includes('SID=abc') && new URLSearchParams(body).get('password') === 'pw-secret-1';
      if (good) { res.statusCode = 302; res.setHeader('location', '/home'); res.end(); return; }
      res.setHeader('content-type', 'text/html');
      res.end(page);
      return;
    }
    res.setHeader('content-type', 'text/html');
    res.end('<h1>home</h1>');
  }));
  if (!server) return;
  const base = `http://127.0.0.1:${server.address().port}`;
  const ng = await run(e2e, 'BAD', `${base}/session`, 'username', 'password', `${base}/login`);
  assert.equal(ng.status, 1);
  assert.deepEqual(lines(ng), ['200', '形: フォーム', 'ログイン: できなかった']);
  const ok = await run(e2e, 'STAFF', `${base}/session`, 'username', 'password', `${base}/login`);
  assert.equal(ok.status, 0);
  assert.deepEqual(lines(ok), ['302', '形: フォーム', 'ログイン: できた']);
  server.close();
});

test('転送が 5 回を超えて続くときは、ログインできなかったとする', async (t) => {
  const server = await listen(t, (req, res) => readBody(req, () => {
    if (req.method === 'GET' && req.url === '/login') { res.setHeader('content-type', 'text/html'); res.end('<form action="/session" method="post"><input type="password" name="password"></form>'); return; }
    res.statusCode = 302;
    res.setHeader('location', '/loop');
    res.end();
  }));
  if (!server) return;
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await run(e2e, 'STAFF', `${base}/session`, 'username', 'password', `${base}/login`);
  assert.equal(r.status, 1);
  assert.equal(lines(r)[2], 'ログイン: できなかった');
  server.close();
});

test('ログインの画面の URL が / で始まるときは、ログインの API の URL を元に絶対の URL にして開き、フォームで送る', async (t) => {
  const got = [];
  const server = await listen(t, (req, res) => readBody(req, (body) => {
    got.push(`${req.method} ${req.url}`);
    if (req.method === 'GET' && req.url === '/app/login') { res.setHeader('content-type', 'text/html'); res.end('<form action="session" method="post"><input name="username"><input type="password" name="password"></form>'); return; }
    if (req.method === 'POST' && req.url === '/app/session') {
      const good = new URLSearchParams(body).get('password') === 'pw-secret-1';
      res.statusCode = 302;
      res.setHeader('location', good ? '/app/home' : '/app/login');
      res.end();
      return;
    }
    if (req.url === '/app/home') { res.setHeader('content-type', 'text/html'); res.end('<h1>home</h1>'); return; }
    res.statusCode = 401;
    res.end();
  }));
  if (!server) return;
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await run(e2e, 'STAFF', `${base}/app/api/login`, 'username', 'password', '/app/login');
  assert.deepEqual(lines(r), ['302', '形: フォーム', 'ログイン: できた']);
  assert.equal(r.status, 0);
  assert.deepEqual(got, ['GET /app/login', 'POST /app/session', 'GET /app/home']);
  server.close();
});

test('応答がないときは 1 で、3 行を出す', () => {
  const r = runSync(e2e, 'STAFF', 'http://127.0.0.1:1/login', 'username', 'password', 'なし');
  assert.equal(r.status, 1);
  assert.deepEqual(r.stdout.trim().split('\n'), ['応答なし', '形: JSON', 'ログイン: できなかった']);
});

test('users.env がないときと引数の誤りは 2 で、理由を出す', () => {
  const r = runSync(path.join(tmp, 'ない'), 'STAFF', 'http://127.0.0.1:1/', 'u', 'p', 'なし');
  assert.equal(r.status, 2);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  assert.equal(runSync(e2e).status, 2);
  // 6 つ目の引数がない呼び出しも、呼び出しの誤り
  assert.equal(runSync(e2e, 'STAFF', 'http://127.0.0.1:1/', 'u', 'p').status, 2);
});
