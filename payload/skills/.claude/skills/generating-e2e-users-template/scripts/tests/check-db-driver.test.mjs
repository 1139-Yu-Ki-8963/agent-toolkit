#!/usr/bin/env node
// 目的: check-db-driver.mjs が、依頼の DB の種類のドライバ 1 つだけを確かめ(PostgreSQL は pg だけで、mysql2 と better-sqlite3 がなくても 0)、版が SKILL.md の前提ツールの表と違うときとないときに 1 になり、--make-folder でツールのフォルダと * の 1 行の .gitignore を作り、SKILL.md の入れるコマンドがその 1 つのドライバの版だけを入れる形で、--install がその行を npm の引数にすることを、架空のツールのフォルダで確かめる。
// 引数: なし
// 読むもの: 1 つ上の check-db-driver.mjs、スキルのフォルダの SKILL.md(前提ツールの表と、OS ごとのインストールのコマンドの表)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のツールのフォルダ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { driverOf, installArgs, toolRows } from '../check-db-driver.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-db-driver.mjs');
const skillMd = fs.readFileSync(path.join(here, '..', '..', 'SKILL.md'), 'utf8');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-db-driver-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
// 架空のドライバを、package.json と有無を見るファイルだけで置く
const fake = (dir, name, version, file) => {
  const d = path.join(dir, 'node_modules', name);
  fs.mkdirSync(path.dirname(path.join(d, file)), { recursive: true });
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name, version }));
  fs.writeFileSync(path.join(d, file), '');
};
try {
  const rows = toolRows(skillMd);
  assert.deepEqual([...rows.keys()].sort(), ['better-sqlite3', 'mysql2', 'pg'], 'SKILL.md の前提ツールの表のスキルごとのツールは、3 つのドライバ');
  assert.equal(driverOf('PostgreSQL'), 'pg', 'PostgreSQL のドライバは pg');
  assert.equal(driverOf('mysql'), 'mysql2', 'MySQL のドライバは mysql2(大文字と小文字を区別しない)');
  assert.equal(driverOf('SQLite'), 'better-sqlite3', 'SQLite のドライバは better-sqlite3');

  // PostgreSQL の依頼では pg だけを確かめる(ほかのドライバがなくても 0)
  const pgOnly = path.join(tmp, 'pg-only');
  fake(pgOnly, 'pg', rows.get('pg').version, rows.get('pg').file);
  let r = run('PostgreSQL', pgOnly);
  assert.equal(r.status, 0, 'pg があれば、mysql2 と better-sqlite3 がなくても 0');
  assert.deepEqual(JSON.parse(r.stdout), { driver: 'pg', version: rows.get('pg').version, installed: true }, '確かめたドライバは pg だけ');
  r = run('MySQL', pgOnly);
  assert.equal(r.status, 1, 'MySQL の依頼で mysql2 がないときは 1');
  assert.equal(JSON.parse(r.stdout).driver, 'mysql2', 'MySQL の依頼で確かめるのは mysql2');

  // 版が表と違うときと、ないときは 1
  const old = path.join(tmp, 'old');
  fake(old, 'pg', '0.0.1', rows.get('pg').file);
  assert.equal(run('PostgreSQL', old).status, 1, '版が表と違うときは 1');
  assert.equal(run('PostgreSQL', path.join(tmp, 'none')).status, 1, 'ツールのフォルダがないときは 1');
  assert.ok(!fs.existsSync(path.join(tmp, 'none')), '確かめるだけのときは、ツールのフォルダを作らない');

  // --make-folder は、ツールのフォルダと .gitignore を作る
  const made = path.join(tmp, 'made', '.tools');
  r = run('PostgreSQL', made, '--make-folder');
  assert.equal(r.status, 0, '--make-folder は 0');
  assert.equal(fs.readFileSync(path.join(made, '.gitignore'), 'utf8'), '*\n', '.gitignore は * の 1 行');
  assert.deepEqual(fs.readdirSync(made), ['.gitignore'], '--make-folder は、ドライバを入れない');

  // SKILL.md の入れるコマンドは、ドライバ 1 つの表の版だけを入れる形で、--install は、その行を npm の引数にして渡す
  for (const [name, row] of rows) {
    assert.ok(skillMd.includes(`| すべての OS | ${name} | \`npm install --prefix "<ツールのフォルダ>" ${name}@${row.version} --save-exact\` |`), `${name} の入れるコマンドは、${name}@${row.version} だけを入れる`);
    assert.deepEqual(installArgs(skillMd, name, '/x/ツール の場所/.tools'), ['install', '--prefix', '/x/ツール の場所/.tools', `${name}@${row.version}`, '--save-exact'], `${name} の --install は、表のコマンドの引数を、空白を含むツールのフォルダでも 1 つの引数にして渡す`);
  }
  assert.equal(installArgs(skillMd, 'oracledb', tmp), null, '表にないドライバの入れるコマンドは null');

  assert.equal(run('なし', path.join(tmp, 'no-db')).status, 3, 'DB の種類が「なし」のときは 3');
  assert.ok(!fs.existsSync(path.join(tmp, 'no-db')), 'DB の種類が「なし」のときは、ツールのフォルダを作らない');
  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run('Oracle', tmp).status, 2, '表にない DB の種類は 2');
  assert.equal(run('SQLite', tmp, '--all').status, 2, '知らない印の引数は 2');
  console.log('check-db-driver.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
