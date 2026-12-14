#!/usr/bin/env node
// 目的: list-account-files.mjs が、名前か中身に seed、fixture、user、account、role を持つファイルだけを、除くフォルダとファイルと出力先のフォルダを除いて、パスの文字の順に出すことと、SQL のファイルの CREATE TABLE と INSERT INTO の列の並びから、パスワードの列を除いた表と列の名前の一覧を出すことと、フォルダでないパスで 2 になることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の list-account-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のアプリのリポジトリ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-account-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-account-files-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const put = (rel, text) => { const f = path.join(tmp, 'app', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
try {
  put('db/seed.sql', 'INSERT INTO stores VALUES (1);\nINSERT INTO users (login_id, role) VALUES (\'a\', \'b\');\n');
  put('db/schema-users.sql', 'CREATE TABLE IF NOT EXISTS "users" (\n  login_id TEXT PRIMARY KEY,\n  price DECIMAL(10, 2),\n  status TEXT,\n  password_hash TEXT,\n  PRIMARY KEY (login_id)\n);\n');
  put('src/config.ts', 'export const roles = ["clerk"];\n');
  put('docs/設計.md', '# 画面の一覧\n');
  put('tests/fixtures/data.json', '{}\n');
  put('README.txt', 'user\n');
  put('node_modules/x/user.js', 'x\n');
  put('secrets/users.json', '{}\n');
  put('.env.local', 'USER=x\n');
  put('e2e/users.env.template', 'x\n');
  put('e2e/info/user-list.md', 'user\n');
  const r = run(path.join(tmp, 'app'), path.join(tmp, 'app', 'e2e'));
  assert.equal(r.status, 0, '列挙は 0 で終わる');
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.files, ['db/schema-users.sql', 'db/seed.sql', 'src/config.ts', 'tests/fixtures/data.json'], '当たるファイルだけを、パスの文字の順に出す');
  assert.deepEqual(out.tables, [{ table: 'users', columns: ['login_id', 'price', 'role', 'status'], hasPasswordColumn: true }], '表ごとに、パスワードの列と列でない定義を除いた列の名前を、文字の順に出し、パスワードの列を持つ表は hasPasswordColumn を true にする');
  const empty = path.join(tmp, 'empty');
  fs.mkdirSync(empty);
  assert.deepEqual(JSON.parse(run(empty).stdout), { files: [], tables: [] }, '当たるファイルがないときは空の一覧');
  assert.equal(run(empty).status, 0, '3 つ目の引数がないときは、0 件でも 0');
  const none = run(empty, path.join(empty, 'e2e'), 'なし');
  assert.equal(none.status, 1, '0 件で、DB の接続の方法が「なし」のときは 1');
  assert.ok(none.stderr.includes('理由: 既存のアカウントが見つからない。') && none.stderr.includes('ユーザーが次にすること: '), '1 のときは、理由とユーザーが次にすることの 2 行を出す');
  assert.equal(run(empty, path.join(empty, 'e2e'), 'SQLite').status, 3, '0 件で、DB の種類を渡したときは 3');
  assert.equal(run(path.join(tmp, 'app'), path.join(tmp, 'app', 'e2e'), 'なし').status, 0, '1 件以上のときは、DB の接続の方法によらず 0');
  assert.equal(run(path.join(tmp, 'none')).status, 2, 'フォルダでないパスは 2');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('list-account-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
