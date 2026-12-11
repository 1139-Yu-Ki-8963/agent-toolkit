#!/usr/bin/env node
// 目的: read-db-users.mjs の buildCountQuery が、問い合わせの条件と、状態の列が null か無効の状態の値でないことを条件に、有効な行の件数だけを数える問い合わせの文を DB の種類ごとのプレースホルダで作ることと、200 件を超える表では行を読まずに件数で決めることを確かめる。件数で決める流れは、ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)に better-sqlite3 があるときだけ、見本の users-table.sql を読み込んだ SQLite で確かめる
// 引数: なし
// 読むもの: このテストと同じフォルダの 見本/(アプリのリポジトリの代わり)、1 つ上の read-db-users.mjs、ツールのフォルダ(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildCountQuery, LIMIT } from '../read-db-users.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'read-db-users.mjs');
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const repo = path.join(here, '見本');
const columns = ['login_id', 'role', 'status', 'store', 'store_id'];
const db = { table: 'users', columns: { id: 'login_id', permission: 'role', belong: 'store', assignments: null, status: 'status' }, inactiveValues: ['deleted', 'locked'] };

const pg = buildCountQuery('PostgreSQL', db, "role = 'clerk'", columns);
assert.equal(pg.sql, 'SELECT COUNT(*) AS "n" FROM "users" WHERE "role" = $1 AND ("status" IS NULL OR CAST("status" AS TEXT) NOT IN ($2, $3))', `PostgreSQL は、条件のあとに無効の状態の値を続きの番号で渡す(${pg.sql})`);
assert.deepEqual(pg.params, ['clerk', 'deleted', 'locked'], '条件の値と無効の状態の値を、この順に渡す');
const my = buildCountQuery('MySQL', db, '', columns);
assert.equal(my.sql, 'SELECT COUNT(*) AS `n` FROM `users` WHERE (`status` IS NULL OR CAST(`status` AS CHAR) NOT IN (?, ?))', `MySQL は CHAR に変えて比べる(${my.sql})`);
assert.equal(buildCountQuery('SQLite', { ...db, inactiveValues: [] }, '', columns).sql, 'SELECT COUNT(*) AS "n" FROM "users"', '無効の状態の値がないときは、条件を付けない');
assert.equal(buildCountQuery('SQLite', { ...db, columns: { id: 'login_id', permission: 'role' } }, '', columns).sql, 'SELECT COUNT(*) AS "n" FROM "users"', '状態の列がないときは、条件を付けない');
assert.throws(() => buildCountQuery('SQLite', db, "password_hash = 'x'", [...columns, 'password_hash']), '条件にパスワードの列を使わない');

let Database = null;
try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
if (!Database) {
  console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、件数で決める流れのケースを飛ばした');
} else {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-users-count-test-'));
  try {
    const file = path.join(tmp, 'app.sqlite');
    const d = new Database(file);
    d.exec(fs.readFileSync(path.join(here, '見本', 'users-table.sql'), 'utf8'));
    // 状態が null の行は有効、locked の行は無効として数える
    d.prepare("INSERT INTO users VALUES ('null-status', 'clerk', NULL, NULL, 'h')").run();
    const resultPath = path.join(tmp, '集めたアカウントの結果.json');
    fs.writeFileSync(resultPath, JSON.stringify({ accounts: [], db }));
    const run = (args) => spawnSync(process.execPath, [script, 'SQLite', 'E2E_TEST_READ_DB_URL', resultPath, tools, repo, ...args], { encoding: 'utf8', env: { ...process.env, E2E_TEST_READ_DB_URL: file } });
    const counted = d.prepare(buildCountQuery('SQLite', db, '', columns).sql).get('deleted', 'locked').n;
    assert.equal(counted, 3, '状態が null の行を有効に数え、locked の行を数えない');
    const small = run([]);
    assert.equal(small.status, 0, `200 件以下のときは行を読んで 0(${small.stderr})`);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'DB の利用者の行.json'), 'utf8')).rows.map((x) => x.id), ['db-only-auditor', 'kita-clerk', 'null-status'], '数えた件数と同じ有効な行を読む');
    const ins = d.prepare("INSERT INTO users VALUES (?, 'clerk', NULL, 'active', 'h')");
    for (let i = 0; i < LIMIT; i += 1) ins.run(`bulk-${String(i).padStart(3, '0')}`);
    d.close();
    const over = run([]);
    assert.equal(over.status, 0, '有効な行が 200 件を超え、条件と集めた ID がないときは 0');
    const out = JSON.parse(fs.readFileSync(path.join(tmp, 'DB の利用者の行.json'), 'utf8'));
    assert.equal(out.notRead.count, LIMIT + 3, '数えた有効な行の件数を書く');
    assert.ok(out.query.startsWith('SELECT COUNT(*)'), `行を読む問い合わせを流さず、件数を数えた問い合わせの文を書く(${out.query})`);
    const cond = run(["role = 'clerk'"]);
    assert.equal(cond.status, 1, '問い合わせの条件で絞っても 200 件を超えるときは 1');
    assert.ok(cond.stderr.includes(`${LIMIT + 2} 件`), `条件で絞った件数を理由に出す(${cond.stderr})`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
console.log('read-db-users-count.test.mjs: すべて合格');
