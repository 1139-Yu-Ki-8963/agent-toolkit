#!/usr/bin/env node
// check-password-file.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
// git は、使う人の全体の設定(全体の除外のファイル)を読まない形で動かす。
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-password-file.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'pwfile-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const SENTINEL = 'Sentinel-PW-9f3a';
const NAMES = ['E2E_USER_ADMIN_PASSWORD', 'E2E_USER_CLERK_PASSWORD'];
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', env });
const quiet = (r) => assert.ok(!r.stdout.includes(SENTINEL) && !r.stderr.includes(SENTINEL), '見張りの値が出力に出た');
const full = (r) => { assert.equal(r.status, 0, r.stdout); quiet(r); return JSON.parse(r.stdout); };
// path は、別のテストで確かめる。ほかのテストは、file、place、ready、missing の 4 つを比べる。
const result = (r) => { const { path: _p, ...rest } = full(r); return rest; };
const FULL = `# パスワードのファイル\n\nE2E_USER_ADMIN_PASSWORD=${SENTINEL}\nE2E_USER_CLERK_PASSWORD="${SENTINEL}-2"\n`;

const app = path.join(tmp, 'app');
fs.mkdirSync(app);
spawnSync('git', ['init', '-q', app], { env });
fs.writeFileSync(path.join(app, '.gitignore'), 'secret/\n');
fs.mkdirSync(path.join(app, 'secret'));
const outside = path.join(tmp, 'outside');
fs.mkdirSync(outside);
const write = (file, text) => { fs.writeFileSync(file, text); return file; };

test('「ない」は、file が「渡されていない」で、path が null で、全部の変数が missing', () => {
  assert.deepEqual(full(run(app, 'ない', ...NAMES)), { file: '渡されていない', place: null, path: null, ready: [], missing: NAMES });
});

test('存在しないパスは、file が「ない」で、path が渡したパスで、全部の変数が missing', () => {
  const none = path.join(outside, 'none.txt');
  assert.deepEqual(full(run(app, none, ...NAMES)), { file: 'ない', place: null, path: none, ready: [], missing: NAMES });
});

test('path は、渡したパスを絶対のパスにした字(準備情報の アカウント.passwordFile に書く値)', () => {
  const f = write(path.join(outside, 'pw-path.txt'), FULL);
  assert.equal(full(run(app, f, ...NAMES)).path, f);
  write(path.join(app, 'secret', 'pw-path.txt'), FULL);
  const rel = full(spawnSync(process.execPath, [script, app, 'secret/pw-path.txt'], { encoding: 'utf8', env, cwd: outside }));
  assert.ok(path.isAbsolute(rel.path) && rel.path.endsWith(path.join('app', 'secret', 'pw-path.txt')), rel.path);
});

test('リポジトリの外で、名前がそろい値が空でなければ、全部が ready', () => {
  const f = write(path.join(outside, 'pw-full.txt'), FULL);
  assert.deepEqual(result(run(app, f, ...NAMES)), { file: 'ある', place: 'リポジトリの外', ready: NAMES, missing: [] });
});

test('名前が足りないときは、ない変数が missing', () => {
  const f = write(path.join(outside, 'pw-short.txt'), `E2E_USER_ADMIN_PASSWORD=${SENTINEL}\n`);
  assert.deepEqual(result(run(app, f, ...NAMES)), { file: 'ある', place: 'リポジトリの外', ready: ['E2E_USER_ADMIN_PASSWORD'], missing: ['E2E_USER_CLERK_PASSWORD'] });
});

test('値が空の変数は missing', () => {
  const f = write(path.join(outside, 'pw-empty.txt'), `E2E_USER_ADMIN_PASSWORD=${SENTINEL}\nE2E_USER_CLERK_PASSWORD=\n`);
  assert.deepEqual(result(run(app, f, ...NAMES)), { file: 'ある', place: 'リポジトリの外', ready: ['E2E_USER_ADMIN_PASSWORD'], missing: ['E2E_USER_CLERK_PASSWORD'] });
});

test('リポジトリの下で git の除外にないときは、値を読まず、全部の変数が missing', () => {
  const f = write(path.join(app, 'pw.txt'), FULL);
  assert.deepEqual(result(run(app, f, ...NAMES)), { file: 'ある', place: 'git の除外にない', ready: [], missing: NAMES });
});

test('リポジトリの下で git の除外にあるときは、名前と値を見る', () => {
  const f = write(path.join(app, 'secret', 'pw.txt'), FULL);
  assert.deepEqual(result(run(app, f, ...NAMES)), { file: 'ある', place: 'git の除外にある', ready: NAMES, missing: [] });
});

test('読めないパス(フォルダ)は、file が「読めない」で、全部の変数が missing', () => {
  assert.deepEqual(result(run(app, outside, ...NAMES)), { file: '読めない', place: 'リポジトリの外', ready: [], missing: NAMES });
});

test('同じ変数の名前は 1 つにまとめ、渡した順に並べる', () => {
  const f = write(path.join(outside, 'pw-dup.txt'), FULL);
  assert.deepEqual(result(run(app, f, NAMES[1], NAMES[0], NAMES[1])).ready, [NAMES[1], NAMES[0]]);
});

test('変数の名前の形が違うか、リポジトリのパスがないと終了コード 2', () => {
  const f = write(path.join(outside, 'pw-call.txt'), FULL);
  for (const r of [run(app, f, 'bad-name'), run(path.join(tmp, 'no-repo'), f, ...NAMES), run(app)]) {
    assert.equal(r.status, 2);
    quiet(r);
  }
});

test('変数の名前が 0 個のときは、file と place を出し、ready と missing を空にする', () => {
  const f = write(path.join(outside, 'pw-none.txt'), FULL);
  assert.deepEqual(result(run(app, f)), { file: 'ある', place: 'リポジトリの外', ready: [], missing: [] });
  assert.deepEqual(result(run(app, 'ない')), { file: '渡されていない', place: null, ready: [], missing: [] });
  assert.deepEqual(result(run(app, write(path.join(app, 'pw-none.txt'), FULL))), { file: 'ある', place: 'git の除外にない', ready: [], missing: [] });
});

test('パスの頭の ~/ は、ホームのフォルダに展開する', () => {
  const home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  write(path.join(home, 'pw-home.txt'), FULL);
  const r = spawnSync(process.execPath, [script, app, '~/pw-home.txt', ...NAMES], { encoding: 'utf8', env: { ...env, HOME: home } });
  assert.deepEqual(result(r), { file: 'ある', place: 'リポジトリの外', ready: NAMES, missing: [] });
});

test('相対のパスは、アプリのリポジトリのパスから解く', () => {
  write(path.join(app, 'secret', 'pw-rel.txt'), FULL);
  const r = spawnSync(process.execPath, [script, app, 'secret/pw-rel.txt', ...NAMES], { encoding: 'utf8', env, cwd: outside });
  assert.deepEqual(result(r), { file: 'ある', place: 'git の除外にある', ready: NAMES, missing: [] });
  write(path.join(outside, 'pw-up.txt'), FULL);
  const up = spawnSync(process.execPath, [script, app, '../outside/pw-up.txt', ...NAMES], { encoding: 'utf8', env, cwd: app });
  assert.deepEqual(result(up), { file: 'ある', place: 'リポジトリの外', ready: NAMES, missing: [] });
});

test('名前の形の誤りの文は、引数の字を出さず、引数の番号だけを出す', () => {
  const f = write(path.join(outside, 'pw-arg.txt'), FULL);
  const r = run(app, f, NAMES[0], SENTINEL, 'lower-name');
  assert.equal(r.status, 2);
  quiet(r);
  assert.match(r.stdout, /4 番目の引数: 変数の名前は英大文字と数字と _ だけ/);
  assert.ok(!r.stdout.includes('lower-name'));
});
