#!/usr/bin/env node
// write-env-local.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-env-local.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'env-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const newDir = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d); return d; };

test('名前だけで、乱数の値の行を足す', () => {
  const dir = newDir('first');
  const r = run(dir, 'admin', 'member-2');
  const text = fs.readFileSync(path.join(dir, '.env.local'), 'utf8');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /書いた変数の数: 2/);
  assert.match(text, /^E2E_USER_ADMIN_PASSWORD=E2e-\S{16}$/m);
  assert.match(text, /^E2E_USER_MEMBER_2_PASSWORD=E2e-\S{16}$/m);
});

test('乱数の値を標準出力と標準エラーに出さない', () => {
  const dir = newDir('quiet');
  const r = run(dir, 'admin', 'viewer');
  const values = fs.readFileSync(path.join(dir, '.env.local'), 'utf8').split('\n').filter(Boolean).map((l) => l.slice(l.indexOf('=') + 1));
  assert.equal(values.length, 2);
  for (const v of values) assert.ok(!r.stdout.includes(v) && !r.stderr.includes(v));
});

test('持ち主だけが読める', { skip: process.platform === 'win32' }, () => {
  const dir = newDir('mode');
  run(dir, 'admin');
  assert.equal(fs.statSync(path.join(dir, '.env.local')).mode & 0o777, 0o600);
});

test('前からある行を残し、ない行だけを足す', () => {
  const dir = newDir('keep');
  const file = path.join(dir, '.env.local');
  fs.writeFileSync(file, '# 前からある行\nOTHER=1\nE2E_USER_ADMIN_PASSWORD=Old-Value\n');
  const before = fs.readFileSync(file, 'utf8');
  const r = run(dir, 'admin', 'viewer');
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /書いた変数の数: 1/);
  assert.match(r.stdout, /前からあった変数の数: 1/);
  assert.ok(text.startsWith(before));
  assert.match(text, /^E2E_USER_VIEWER_PASSWORD=E2e-\S{16}$/m);
  assert.equal(text.split('\n').filter((l) => l.startsWith('E2E_USER_ADMIN_PASSWORD=')).length, 1);
});

test('名前の形が違うと終了コード 2', () => {
  const dir = newDir('bad');
  assert.equal(run(dir, 'Bad Name').status, 2);
});

test('名前の形の誤りの文は、引数の字を出さず、引数の番号だけを出し、.env.local を作らない', () => {
  const dir = newDir('bad-quiet');
  const r = run(dir, 'admin', 'Sentinel-PW-9f3a');
  assert.equal(r.status, 2);
  assert.match(r.stdout, /3 番目の引数: e2e の名前は英小文字と数字と - だけ/);
  assert.ok(!r.stdout.includes('Sentinel-PW-9f3a') && !r.stderr.includes('Sentinel-PW-9f3a'));
  assert.ok(!fs.existsSync(path.join(dir, '.env.local')));
});

test('「=」を含む引数は終了コード 2 で、その字を出さず、.env.local を作らない', () => {
  const dir = newDir('equal');
  const r = run(dir, 'clerk=Shop-Pass-01', 'manager');
  assert.equal(r.status, 2);
  assert.ok(!r.stdout.includes('Shop-Pass-01') && !r.stderr.includes('Shop-Pass-01'));
  assert.ok(!fs.existsSync(path.join(dir, '.env.local')));
});

test('「=」を含む引数は、前からある .env.local を変えない', () => {
  const dir = newDir('equal-keep');
  const file = path.join(dir, '.env.local');
  fs.writeFileSync(file, 'E2E_USER_LIBRARIAN_PASSWORD=Old-Value\n');
  const r = run(dir, 'librarian=Lib-Pass-02', 'reader');
  assert.equal(r.status, 2);
  assert.ok(!r.stdout.includes('Lib-Pass-02') && !r.stderr.includes('Lib-Pass-02'));
  assert.equal(fs.readFileSync(file, 'utf8'), 'E2E_USER_LIBRARIAN_PASSWORD=Old-Value\n');
});

test('「名前=」の空の値も終了コード 2', () => {
  const dir = newDir('empty');
  assert.equal(run(dir, 'librarian=').status, 2);
});
