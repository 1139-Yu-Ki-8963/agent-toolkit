#!/usr/bin/env node
// 目的: test-env.mjs の find-users と add-users が、利用者の表を読むコマンドの出力にない利用者だけを挙げ、追加するコマンドに ID とパスワードを環境変数で渡して結果を伏せて返し、コマンドを起動できないときと引数の誤りで 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-env.mjs の find-users と add-users、決まり/まとめ.sql/check-users-env.sql、read-masked.mjs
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-env.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-and-add-users-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const app = path.join(tmp, 'app'); const e2e = path.join(app, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
const lines = (n, id, pw) => `E2E_USER_${n}_ID=${id}\nE2E_USER_${n}_ROLE=店員\nE2E_USER_${n}_PASSWORD=${pw}\n`;
fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), lines('TANAKA', 'tanaka', 'Himitsu-4821') + lines('SATO', 'sato', 'Himitsu-7730'));
fs.writeFileSync(path.join(e2e, 'secrets', 'generated.env'), lines('E2E_CLERK', 'e2e-clerk', 'Himitsu-9954'));
let k = 0;
const run = (mode, obj) => { const f = path.join(tmp, `j${k++}.json`); fs.writeFileSync(f, JSON.stringify(obj)); return spawnSync(process.execPath, [script, `${mode}-users`, f, e2e], { encoding: 'utf8' }); };
const node = (code) => [process.execPath, '-e', code];

test('find: ID がそのままの字で出力にある利用者だけを、あるとみなす', () => {
  const r = run('find', { 確かめる利用者: ['TANAKA', 'SATO'], 読むコマンド: node("console.log('tanaka-2\\ntanaka\\nsato2')") });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ない利用者: ['SATO'] });
  assert.deepEqual(JSON.parse(run('find', { 確かめる利用者: [], 読むコマンド: [] }).stdout), { ない利用者: [] });
});

test('find: 読むコマンドが落ちたときと、secrets にない利用者は 2', () => {
  for (const x of [{ 確かめる利用者: ['TANAKA'], 読むコマンド: node('process.exit(3)') }, { 確かめる利用者: ['NONE'], 読むコマンド: node('') }]) {
    const r = run('find', x);
    assert.equal(r.status, 2);
    // 中止の 2 行が出ることを確かめるため
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  }
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});

test('find と add: コマンドがないときと、読むコマンドの中で呼ぶコマンドがない(127)ときは、ない物の名前を出して 127', () => {
  const none = path.join(tmp, 'ない');
  for (const [mode, x] of [
    ['find', { 確かめる利用者: ['TANAKA'], 読むコマンド: [none] }],
    ['find', { 確かめる利用者: ['TANAKA'], 読むコマンド: node('process.exit(127)') }],
    ['add', { 追加するもの: [{ 種類: '既にある利用者', 中身: 'TANAKA', 手段: '初期データの仕組み', コマンド: [none] }] }],
  ]) {
    const r = run(mode, x);
    assert.equal(r.status, 127, r.stderr);
    assert.match(r.stderr, /^理由: ない物: .+\nユーザーが次にすること: .+/m);
  }
});

test('add: 2 件目のコマンドがないときは、1 件目も実行せずに 127', () => {
  const mark = path.join(tmp, '追加した印');
  const add = (コマンド) => ({ 種類: '既にある利用者', 中身: 'TANAKA', 手段: '初期データの仕組み', コマンド });
  const r = run('add', { 追加するもの: [add(node(`require('fs').writeFileSync(${JSON.stringify(mark)}, 'x')`)), add(['kono-command-ha-nai'])] });
  assert.equal(r.status, 127, r.stderr);
  assert.match(r.stderr, /ない物: kono-command-ha-nai/);
  assert.equal(fs.existsSync(mark), false);
});

test('add: 値は環境変数で渡し、出力のパスワードを伏せ、標準入力のファイルを渡し、落ちたコマンドの終了コードを返す', () => {
  fs.writeFileSync(path.join(app, 'seed.sql'), 'insert 1;\n');
  const r = run('add', { 追加するもの: [
    { 種類: '追加した利用者', 中身: 'E2E_CLERK', 手段: 'アプリの管理の画面', コマンド: node('console.log(process.env.E2E_TEMP_ID, process.env.E2E_TEMP_PASSWORD)') },
    { 種類: '既にある利用者', 中身: 'TANAKA', 手段: '初期データの仕組み', コマンド: node("process.stdin.pipe(process.stdout); process.exitCode = process.env.E2E_TEMP_ID ? 9 : 4"), 標準入力のファイル: 'seed.sql' },
    { 種類: '既にある利用者', 中身: 'SATO', 手段: '追加できない', 理由: '作る手段がない' },
  ] });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.追加した結果[0].終了コード, 0);
  // ID は届き、パスワードの字は出ないことを確かめるため
  assert.match(out.追加した結果[0].出力, /e2e-clerk/);
  assert.equal(r.stdout.includes('Himitsu'), false);
  assert.deepEqual([out.追加した結果[1].終了コード, out.追加した結果[1].出力], [4, 'insert 1;']);
  assert.deepEqual(out.追加できない利用者, [{ 名前: 'SATO', 理由: '作る手段がない' }]);
});
