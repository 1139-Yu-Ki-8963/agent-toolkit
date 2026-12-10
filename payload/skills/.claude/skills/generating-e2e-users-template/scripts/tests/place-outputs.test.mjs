#!/usr/bin/env node
// 目的: place-outputs.mjs が、ないファイルをフォルダを作って書き、.mjs を実行できる形にし、中身が同じファイルを書かず、中身が違うファイルがあるときは --overwrite がなければ何も書かずに上書きするパスを出して 1 で終わり、--overwrite があれば上書きし、secrets/ の下には書かずに 2 で終わることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の place-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'place-outputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'place-outputs-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const FILES = ['users.env.template', 'fill-users-env.mjs', 'info/既存のアカウント.html'];
try {
  const out = path.join(tmp, 'out');
  for (const f of FILES) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), `${f}\n`); }
  const dest = path.join(tmp, 'app', 'e2e');
  let r = run(out, dest);
  assert.equal(r.status, 0, `出力先にファイルがないときは書いて 0(${r.stderr})`);
  assert.deepEqual(JSON.parse(r.stdout).map((x) => x.state), ['ない', 'ない', 'ない'], '比べた結果は、すべて「ない」');
  for (const f of FILES) assert.equal(fs.readFileSync(path.join(dest, f), 'utf8'), `${f}\n`, `${f} を、フォルダを作って書く`);
  if (process.platform !== 'win32') assert.ok((fs.statSync(path.join(dest, 'fill-users-env.mjs')).mode & 0o111) !== 0, '.mjs を実行できる形にする');

  r = run(out, dest);
  assert.equal(r.status, 0, '中身が同じときは 0');
  assert.deepEqual(JSON.parse(r.stdout).map((x) => x.state), ['同じ', '同じ', '同じ'], '比べた結果は、すべて「同じ」');

  fs.writeFileSync(path.join(dest, 'users.env.template'), 'old\n');
  fs.rmSync(path.join(dest, 'info'), { recursive: true });
  r = run(out, dest);
  assert.equal(r.status, 1, '中身が違うファイルがあり、--overwrite がないときは 1');
  assert.deepEqual(JSON.parse(r.stdout).overwrite, [path.join(dest, 'users.env.template')], '上書きするパスの一覧を出す');
  assert.equal(fs.readFileSync(path.join(dest, 'users.env.template'), 'utf8'), 'old\n', '--overwrite がないときは、違うファイルを書かない');
  assert.ok(!fs.existsSync(path.join(dest, 'info')), '--overwrite がないときは、ないファイルも書かない');

  r = run(out, dest, '--overwrite');
  assert.equal(r.status, 0, '--overwrite のときは 0');
  assert.equal(fs.readFileSync(path.join(dest, 'users.env.template'), 'utf8'), 'users.env.template\n', '--overwrite のときは、違うファイルを上書きする');
  assert.ok(fs.existsSync(path.join(dest, 'info', '既存のアカウント.html')), '--overwrite のときは、ないファイルも書く');

  r = run(out, path.join(tmp, 'app', 'secrets'));
  assert.equal(r.status, 2, 'secrets/ の下は 2');
  assert.ok(!fs.existsSync(path.join(tmp, 'app', 'secrets')), 'secrets/ の下に書かない');
  assert.equal(run(path.join(tmp, 'none'), dest).status, 2, '書く中身がないときは 2');
  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(out, dest, '--all').status, 2, '知らない印の引数は 2');
  console.log('place-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
