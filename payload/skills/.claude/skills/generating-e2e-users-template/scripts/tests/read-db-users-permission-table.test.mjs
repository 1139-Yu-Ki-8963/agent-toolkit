#!/usr/bin/env node
// 目的: 権限が利用者の表になく、ID でつながる別の表にある DB に向けて、read-db-users.mjs の buildQuery が、db.permissionTable を持つときに、表の別名を付けた列で利用者の表に権限の表を LEFT JOIN でつなぐ問い合わせを作り、持たないときは前と同じ問い合わせを作ることと、buildCountQuery が利用者の表の行だけを数えることと、check-collected-accounts.mjs が permissionTable の形と、columns.permission との片方だけを持つことと、表と列の一覧にない名前を確かめることと、新しい dbNotRead の選択肢を通すことを確かめる。ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)に better-sqlite3 があるときだけ、SQLite の見本の DB で、1 人が 2 つの権限の行を持つ利用者が merge-accounts.mjs で 1 人にまとまり権限が 2 つになることを確かめる
// 引数: なし
// 読むもの: 1 つ上の read-db-users.mjs、check-collected-accounts.mjs、merge-accounts.mjs、ツールのフォルダの better-sqlite3(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のアプリのリポジトリと SQLite の見本の DB。終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildQuery, buildCountQuery } from '../read-db-users.mjs';
import { checkCollected } from '../check-collected-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..');
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-users-permission-table-test-'));
const run = (script, args, extraEnv = {}) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', env: { ...process.env, ...extraEnv } });
try {
  const users = ['id', 'login_id', 'status'];
  const roles = ['user_id', 'role_name'];
  const db = { table: 'users', columns: { id: 'login_id', permission: null, status: 'status' }, inactiveValues: ['deleted'], permissionTable: { table: 'user_roles', idColumn: 'user_id', userIdColumn: 'id', permissionColumn: 'role_name' } };

  // 1. 問い合わせの文
  const q = buildQuery('SQLite', db, "status <> 'x'", users, ['a', 'b'], roles);
  assert.equal(q.sql, 'SELECT "u"."login_id" AS "id", "p"."role_name" AS "permission", "u"."status" AS "status" FROM "users" "u" LEFT JOIN "user_roles" "p" ON "p"."user_id" = "u"."id" WHERE "u"."status" <> ? AND "u"."login_id" IN (?, ?) ORDER BY "u"."login_id", "p"."role_name"', '権限の表を別名付きの列で LEFT JOIN でつなぐ');
  assert.deepEqual(q.params, ['x', 'a', 'b'], '値はプレースホルダで渡す');
  assert.ok(buildQuery('MySQL', db, '', users, [], roles).sql.includes('LEFT JOIN `user_roles` `p` ON `p`.`user_id` = `u`.`id`'), 'MySQL は ` で囲む');
  const plain = { table: 'users', columns: { id: 'login_id', permission: 'role' }, inactiveValues: [] };
  assert.equal(buildQuery('SQLite', plain, '', ['login_id', 'role']).sql, 'SELECT "login_id" AS "id", "role" AS "permission" FROM "users" ORDER BY "login_id"', '権限の表がないときは、前と同じ問い合わせ');
  const c = buildCountQuery('SQLite', db, '', users, roles);
  assert.equal(c.sql, 'SELECT COUNT(*) AS "n" FROM "users" WHERE ("status" IS NULL OR CAST("status" AS TEXT) NOT IN (?))', '件数は利用者の表の行だけで数える');
  assert.throws(() => buildQuery('SQLite', { ...db, columns: { ...db.columns, permission: 'status' } }, '', users, [], roles), 'columns.permission と permissionTable の両方は断る');
  assert.throws(() => buildQuery('SQLite', { ...db, permissionTable: { ...db.permissionTable, permissionColumn: 'role' } }, '', users, [], roles), '権限の表の列の一覧にない列を断る');
  assert.throws(() => buildQuery('SQLite', { ...db, permissionTable: { ...db.permissionTable, userIdColumn: 'uid' } }, '', users, [], roles), '利用者の表の列の一覧にないつなぐ列を断る');
  assert.throws(() => buildQuery('SQLite', { ...db, permissionTable: null }, '', users), '権限の列も権限の表もないときは断る');

  // 2. 結果の JSON の確かめ
  const repo = path.join(tmp, 'app');
  fs.mkdirSync(path.join(repo, 'db'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'db', 'schema.sql'), 'CREATE TABLE users (id INTEGER PRIMARY KEY, login_id TEXT, status TEXT, password_hash TEXT);\nCREATE TABLE user_roles (user_id INTEGER, role_name TEXT);\n');
  const tables = [{ table: 'user_roles', columns: roles }, { table: 'users', columns: users }];
  assert.deepEqual(checkCollected({ accounts: [], db }, repo, tables), [], 'permissionTable を持つ結果は確かめに合う');
  const errs = (d) => checkCollected({ accounts: [], db: d }, repo, tables);
  assert.ok(errs({ ...db, columns: { ...db.columns, permission: 'status' } }).some((e) => e.includes('両方を持つ')), 'columns.permission と permissionTable の両方は合わない');
  assert.ok(errs({ ...db, permissionTable: null }).some((e) => e.startsWith('$.db.columns.permission')), '権限の列も権限の表もないのは合わない');
  assert.ok(errs({ ...db, permissionTable: { ...db.permissionTable, table: 'roles' } }).some((e) => e.startsWith('$.db.permissionTable.table')), '一覧にない権限の表は合わない');
  assert.ok(errs({ ...db, permissionTable: { ...db.permissionTable, idColumn: 'uid' } }).some((e) => e.startsWith('$.db.permissionTable.idColumn')), '権限の表の一覧にない列は合わない');
  assert.ok(errs({ ...db, permissionTable: { ...db.permissionTable, extra: 'x' } }).some((e) => e.startsWith('$.db.permissionTable.extra')), '形にない欄は合わない');
  assert.ok(errs({ ...db, permissionTable: { ...db.permissionTable, table: 'users' } }).some((e) => e.includes('利用者の表と同じ表')), '利用者の表と同じ表は合わない');
  const acc = { id: 'x', permission: 'clerk', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'db/schema.sql', line: 1, quote: 'login_id' }] };
  assert.ok(!checkCollected({ accounts: [acc], db: null, dbNotRead: '利用者の表に権限の列がなく、権限が別の表にある' }, repo, tables).some((e) => e.startsWith('$.dbNotRead')), '新しい dbNotRead の選択肢を通す');

  // 3. SQLite の見本の DB で読む
  let Database = null;
  try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
  if (!Database) {
    console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、SQLite の見本の DB で権限の表をつないで読むケースを飛ばした');
  } else {
    const file = path.join(tmp, 'roles.sqlite');
    const d = new Database(file);
    d.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, login_id TEXT, status TEXT, password_hash TEXT);\nINSERT INTO users VALUES (1, 'kita-clerk', 'active', 'h'), (2, 'old-user', 'deleted', 'h'), (3, 'no-role', 'active', 'h');\nCREATE TABLE user_roles (user_id INTEGER, role_name TEXT);\nINSERT INTO user_roles VALUES (1, 'clerk'), (1, 'manager'), (2, 'clerk');\n");
    d.close();
    const dir = path.join(tmp, 'work');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, '集めたアカウントの結果.json'), JSON.stringify({ accounts: [], db }));
    const chk = run('check-collected-accounts.mjs', [path.join(dir, '集めたアカウントの結果.json'), repo]);
    assert.equal(chk.status, 0, `結果は確かめに合う(${chk.stderr})`);
    const rd = run('read-db-users.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', path.join(dir, '集めたアカウントの結果.json'), tools, repo], { E2E_TEST_READ_DB_URL: file });
    assert.equal(rd.status, 0, `権限の表をつないで読む(${rd.stderr})`);
    const read = JSON.parse(fs.readFileSync(path.join(dir, 'DB の利用者の行.json'), 'utf8'));
    assert.deepEqual(read.rows.map((r) => [r.id, r.permission]), [['kita-clerk', 'clerk'], ['kita-clerk', 'manager']], '有効な利用者の行を、権限の行ごとに読む');
    assert.deepEqual(read.noRoleIds, ['no-role'], '権限の行がなく所属もない利用者は除き、その ID を書く');
    assert.ok(rd.stdout.includes('2 件(利用者 1 人)') && rd.stdout.includes('除いた利用者: no-role'), `標準出力は行の数と人の数と、除いた利用者を持つ(${rd.stdout})`);
    assert.equal(run('merge-accounts.mjs', [dir, '--at', '2026-01-01 09:00']).status, 0, 'まとめは 0');
    const list = JSON.parse(fs.readFileSync(path.join(dir, '集めたアカウントの一覧.json'), 'utf8'));
    const kita = list.accounts.find((a) => a.id === 'kita-clerk');
    assert.ok(kita && kita.role.includes('clerk') && kita.role.includes('manager'), `2 つの権限の行を持つ利用者は 1 人にまとまり、権限が 2 つになる(${kita && kita.role})`);
    assert.ok(!list.accounts.some((a) => a.id === 'no-role'), '権限の行がない利用者は、一覧に入らない(雛形に ROLE が空の行を作らない)');
  }
  console.log('read-db-users-permission-table.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
