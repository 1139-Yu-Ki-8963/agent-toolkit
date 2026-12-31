#!/usr/bin/env node
// 目的: list-account-files.mjs が、パスか中身に seed、fixture、user、account、role を持つファイルだけを、除くフォルダとファイルと出力先のフォルダを除いて、パスの文字の順に出すことと、0 件のときに 1、フォルダでないパスと、読む権限のないフォルダがあるときに 2 になることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の list-account-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のアプリのリポジトリ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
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
  const empty = path.join(tmp, 'empty');
  fs.mkdirSync(empty);
  const none = run(empty, path.join(empty, 'e2e'));
  assert.equal(none.status, 1, '当たるファイルが 0 件のときは 1');
  assert.deepEqual(JSON.parse(none.stdout), { files: [] }, '0 件のときは、空の一覧を出す');
  assert.ok(none.stderr.includes('理由: 既存のアカウントが見つからない。') && none.stderr.includes('ユーザーが次にすること: '), '1 のときは、理由とユーザーが次にすることの 2 行を出す');
  assert.equal(run(path.join(tmp, 'none')).status, 2, 'フォルダでないパスは 2');
  assert.equal(run().status, 2, '引数がないときは 2');
  // Windows と管理者の実行では、権限を外しても読めるので、この確かめを行わない
  if (process.platform !== 'win32' && process.getuid() !== 0) {
    const closed = path.join(tmp, 'app', 'db');
    fs.chmodSync(closed, 0o000);
    try {
      const locked = run(path.join(tmp, 'app'), path.join(tmp, 'app', 'e2e'));
      assert.equal(locked.status, 2, '読む権限のないフォルダがあるときは 2');
      assert.ok(locked.stderr.startsWith('理由: ') && locked.stderr.includes(closed) && locked.stderr.includes('ユーザーが次にすること: '), '読めないフォルダのパスと、次にすることを出す');
      assert.equal(locked.stdout, '', '一部だけの一覧を出さない');
    } finally { fs.chmodSync(closed, 0o755); }
  }
  console.log('list-account-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
