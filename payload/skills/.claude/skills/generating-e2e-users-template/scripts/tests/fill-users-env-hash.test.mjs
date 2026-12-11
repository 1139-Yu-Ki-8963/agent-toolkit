#!/usr/bin/env node
// 目的: assets/fill-users-env.mjs の --from-file が、パスワードのファイルに、引用符で囲まない値で # を持つ行があるときに、その行の番号と変数の名前と利用者の ID を挙げ、値を引用符で囲むように知らせて、secrets/users.env を書かずに終了コード 2 で止まり、パスワードの字を出さないことと、引用符で囲んだ値の # は止めずに写すことを、架空の値で確かめる。
// 引数: なし
// 読むもの: 1 つ上の 1 つ上の assets/fill-users-env.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fill-users-env-hash-test-'));
try {
  fs.copyFileSync(path.join(here, '..', '..', 'assets', 'fill-users-env.mjs'), path.join(tmp, 'fill-users-env.mjs'));
  fs.writeFileSync(path.join(tmp, 'users.env.template'), 'E2E_USER_ADMIN_ID=admin\nE2E_USER_ADMIN_ROLE=admin\nE2E_USER_ADMIN_PASSWORD=\n\nE2E_USER_CLERK_ID=clerk-a\nE2E_USER_CLERK_ROLE=clerk\nE2E_USER_CLERK_PASSWORD=\n');
  // 架空のパスワードは、流すたびに作る(テストの中にパスワードの字を書かないため)
  const head = crypto.randomBytes(6).toString('hex');
  const tail = crypto.randomBytes(6).toString('hex');
  const run = (file) => spawnSync(process.execPath, [path.join(tmp, 'fill-users-env.mjs'), '--from-file', file], { encoding: 'utf8', input: '' });

  const bad = path.join(tmp, 'bad.env');
  fs.writeFileSync(bad, `# 架空のパスワードのファイル\nE2E_USER_ADMIN_ID=admin\nE2E_USER_ADMIN_PASSWORD=${head}#${tail}\nE2E_USER_CLERK_ID=clerk-a\nE2E_USER_CLERK_PASSWORD='${head}#${tail}'\n`);
  const r = run(bad);
  assert.equal(r.status, 2, '引用符で囲まない値で # を持つ行があると 2');
  assert.ok(r.stderr.includes('3 行目の E2E_USER_ADMIN_PASSWORD(ID admin)'), `行の番号と変数の名前と ID を挙げる(${r.stderr})`);
  assert.ok(!r.stderr.includes('5 行目'), '引用符で囲んだ値の # は挙げない');
  assert.ok(!r.stderr.includes('1 行目'), '# で始まる注釈の行は挙げない');
  assert.ok(r.stderr.includes('引用符で囲んで'), '値を引用符で囲むように知らせる');
  assert.ok(!(r.stdout + r.stderr).includes(head) && !(r.stdout + r.stderr).includes(tail), 'パスワードの字を出さない');
  assert.ok(!fs.existsSync(path.join(tmp, 'secrets', 'users.env')), 'secrets/users.env を書かない');

  const good = path.join(tmp, 'good.env');
  fs.writeFileSync(good, `E2E_USER_ADMIN_ID=admin\nE2E_USER_ADMIN_PASSWORD="${head}#${tail}"\nE2E_USER_CLERK_ID=clerk-a\nE2E_USER_CLERK_PASSWORD='${head}#${tail}'\n`);
  const g = run(good);
  assert.equal(g.status, 0, `引用符で囲んだ値の # は止めない(${g.stderr})`);
  const written = parseEnv(fs.readFileSync(path.join(tmp, 'secrets', 'users.env'), 'utf8'));
  assert.equal(written.E2E_USER_ADMIN_PASSWORD, `${head}#${tail}`, '# から後ろも欠けずに写す');
  console.log('fill-users-env-hash.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
