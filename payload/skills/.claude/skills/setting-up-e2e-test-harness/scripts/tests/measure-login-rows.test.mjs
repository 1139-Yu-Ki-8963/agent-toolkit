#!/usr/bin/env node
// 目的: test-env.mjs の measure-login と、ログインの手段の決まり login.sql が、形と欄の食い違いを見分け、一時の利用者を追加してログインの前とあとの件数を数えて消し、ログインできないときと追加できないときに 5、DB に入れないときに 2 で終わり、パスワードの字を出さないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-env.mjs の measure-login と、それが読む部品
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。127.0.0.1 の空いたポートで待ち受ける試しのサーバー(終わる前に止める)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-env.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'measure-login-rows-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 試しのサーバーと同じプロセスで待つので、子のプロセスは非同期で動かす
const start = (...a) => new Promise((resolve) => {
  const c = spawn(process.execPath, a);
  let stdout = ''; let stderr = '';
  c.stdout.on('data', (d) => { stdout += d; }); c.stderr.on('data', (d) => { stderr += d; });
  c.on('close', (status) => resolve({ status, stdout, stderr }));
});
const run = (...a) => start(script, 'measure-login', ...a);
// step 4-16 のコマンドと同じ形で、決まりを流す
const skill = path.join(path.dirname(script), '..');
const check = (file) => start(path.join(skill, '../共通/scripts/shared/確かめる.mjs'), path.join(skill, 'references/決めた結果/login.sql'), '--形', `結果=${path.join(skill, 'references/ログインの手段.schema.json')}`, `結果=${file}`, '--BOMを残す');
const dbFile = path.join(tmp, 'test.db');
const db = new DatabaseSync(dbFile);
db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, pw TEXT NOT NULL); CREATE TABLE logins (id INTEGER PRIMARY KEY, who TEXT NOT NULL);');
db.close();
const sql = (text, ...v) => { const d = new DatabaseSync(dbFile); try { return d.prepare(text).all(...v); } finally { d.close(); } };
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_STAFF_ID=staff\nE2E_USER_STAFF_ROLE=店員\nE2E_USER_STAFF_PASSWORD=pw-secret-1\n');
const wj = (n, v) => { const f = path.join(tmp, n); fs.writeFileSync(f, JSON.stringify(v)); return f; };
const info = (kind, command) => ({ categories: { データ: { db: { kind: { value: kind }, command: { value: command } } } } });
const node = (body) => [process.execPath, '-e', `const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(${JSON.stringify(dbFile)});const e=process.env;${body}`];
const temp = (url, x = {}) => ({
  利用者: '一時の利用者', 名前: 'なし', 'ログインの API の URL': url, 'ID の欄': 'user', 'パスワードの欄': 'pass', ログインの画面: 'なし',
  追加するコマンド: node("d.prepare('INSERT INTO users VALUES (?, ?)').run(e.E2E_TEMP_ID, e.E2E_TEMP_PASSWORD)"),
  消すコマンド: node("d.prepare('DELETE FROM users WHERE id = ?').run(e.E2E_TEMP_ID)"), 件数を数えるコマンド: {}, ...x,
});
const servers = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } });
let seen = '';
const listen = async (t) => {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const j = JSON.parse(body);
      seen = j.pass;
      const ok = sql('SELECT id FROM users WHERE id = ? AND pw = ?', j.user, j.pass).length === 1;
      if (ok) sql('INSERT INTO logins (who) VALUES (?) RETURNING id', j.user);
      res.statusCode = ok ? 200 : 401; res.end();
    });
  });
  try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); } catch { t.skip('127.0.0.1 で待ち受けられない環境'); return null; }
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/login`;
};

test('ログインの手段の決まり: 合えば 0、「決まらない」と、利用者とコマンドの食い違いと、環境変数で受けないコマンドは 1', { skip: AJV_SKIP }, async () => {
  const url = 'http://127.0.0.1:1/login';
  assert.equal((await check(wj('ok.json', temp(url)))).status, 0);
  const undecided = await check(wj('u.json', temp('決まらない')));
  assert.equal(undecided.status, 1); assert.match(undecided.stdout, /決めていない/);
  const none = await check(wj('n.json', temp(url, { 消すコマンド: [] })));
  assert.equal(none.status, 1); assert.match(none.stdout, /消すコマンド",\s*"理由": .*コマンドがない/);
  const fixed = await check(wj('f.json', temp(url, { 追加するコマンド: node("d.exec('SELECT 1')") })));
  assert.equal(fixed.status, 1); assert.match(fixed.stdout, /環境変数 E2E_TEMP_ID と E2E_TEMP_PASSWORD がない/);
  assert.equal((await check(wj('x.json', { 利用者: '一時の利用者' }))).status, 1);
});

test('一時の利用者でログインし、増えた表と件数を出し、利用者を消し、パスワードを出さない', { skip: AJV_SKIP }, async (t) => {
  const url = await listen(t);
  if (!url) return;
  const r = await run(wj('info.json', info('sqlite', dbFile)), wj('w.json', temp(url)), e2e);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual([j.ログイン, j.増えた表, j.前.users, j.あと.users], ['できた', { logins: 1 }, 1, 1]);
  assert.ok(seen.length > 20 && !r.stdout.includes(seen));
  assert.equal(sql('SELECT id FROM users').length, 0);
});

test('project の DB は、件数を数えるコマンドで数える', { skip: AJV_SKIP }, async (t) => {
  const url = await listen(t);
  if (!url) return;
  const counts = { logins: node("process.stdout.write(String(d.prepare('SELECT count(*) n FROM logins').get().n))") };
  const r = await run(wj('infop.json', info('project', 'なし')), wj('wp.json', temp(url, { 件数を数えるコマンド: counts })), e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).増えた表, { logins: 1 });
});

test('応答がないときと、追加するコマンドが失敗したときは 5 で理由を持ち、追加した利用者を残さない', { skip: AJV_SKIP }, async () => {
  const i = wj('info5.json', info('sqlite', dbFile));
  const r = await run(i, wj('w5.json', temp('http://127.0.0.1:1/login')), e2e);
  assert.equal(r.status, 5, r.stderr);
  assert.match(JSON.parse(r.stdout).理由, /ログインできなかった\(状態 応答なし/);
  assert.equal(sql('SELECT id FROM users').length, 0);
  const add = await run(i, wj('w6.json', temp('http://127.0.0.1:1/login', { 追加するコマンド: [process.execPath, '-e', 'process.env.E2E_TEMP_ID;process.env.E2E_TEMP_PASSWORD;process.exit(3)'] })), e2e);
  assert.equal(add.status, 5); assert.match(JSON.parse(add.stdout).理由, /終了コードが 3/);
});

test('既にある利用者のパスワードを出さず、users.env にない名前と、ない DB のファイルと、引数の誤りは 2', { skip: AJV_SKIP }, async () => {
  const real = (name) => temp('http://127.0.0.1:1/login', { 利用者: '既にある利用者', 名前: name, 追加するコマンド: [], 消すコマンド: [] });
  const i = wj('info7.json', info('sqlite', dbFile));
  const r = await run(i, wj('w7.json', real('STAFF')), e2e);
  assert.equal(r.status, 5); assert.ok(!(r.stdout + r.stderr).includes('pw-secret-1'));
  const no = await run(i, wj('w8.json', real('NOBODY')), e2e);
  assert.equal(no.status, 2); assert.match(no.stderr, /^理由: .*\nユーザーが次にすること: /);
  const nodb = await run(wj('info8.json', info('sqlite', path.join(tmp, 'ない.db'))), wj('w9.json', real('STAFF')), e2e);
  assert.equal(nodb.status, 2); assert.ok(!fs.existsSync(path.join(tmp, 'ない.db')));
  assert.equal((await run()).status, 2);
});
