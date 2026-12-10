#!/usr/bin/env node
// 目的: read-db-users.mjs が、環境変数がないときにドライバを読み込まずに 1 で終わり、問い合わせが列の対応の列だけを選び、条件の値を DB の種類ごとのプレースホルダで渡し、表の列の一覧にない列とパスワードの列と形の違う条件を断り、無効の行を除いた有効な行が 201 行のときに、問い合わせの条件がなければ行を書かずに DB を読まなかった理由を書いて 0 で、条件があれば 1 で終わることを確かめる。ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)に better-sqlite3 があるときだけ、見本の users-table.sql を読み込んだ SQLite で流して確かめる
// 引数: なし
// 読むもの: このテストと同じフォルダの 見本/(アプリのリポジトリの代わり。users-table.sql と seed.sql の表と列の名前)、1 つ上の read-db-users.mjs、スキルのフォルダの .tools/(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildQuery, parseCondition, activeRows, kindOf, LIMIT } from '../read-db-users.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'read-db-users.mjs');
// ツールのフォルダは、環境変数 E2E_USERS_TOOLS_DIR があればそのフォルダ、なければスキルのフォルダの .tools/ とする(作業のフォルダのドライバで流せるようにするため)
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const repo = path.join(here, '見本');
const columns = ['login_id', 'role', 'status', 'store', 'store_id'];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-users-test-'));
const db = { table: 'users', columns: { id: 'login_id', permission: 'role', belong: 'store', assignments: null, status: 'status' }, inactiveValues: ['deleted', 'locked'] };
// 親の環境の同じ名前の変数を消してから、ケースの値だけを入れる
const env = (extra) => { const e = { ...process.env }; delete e.E2E_TEST_READ_DB_URL; return { ...e, ...extra }; };
const run = (args, extraEnv = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: env(extraEnv) });
try {
  const resultPath = path.join(tmp, '集めたアカウントの結果.json');
  fs.writeFileSync(resultPath, JSON.stringify({ accounts: [], db }));

  // 環境変数がないときは、ドライバを読み込む前に 1 で終わる(ツールのフォルダがなくても流せる)
  const r = run(['SQLite', 'E2E_TEST_READ_DB_URL', resultPath, path.join(tmp, 'no-tools'), repo]);
  assert.equal(r.status, 1, '環境変数がないときは 1');
  assert.ok(r.stderr.includes('E2E_TEST_READ_DB_URL'), '環境変数の名前を標準エラーに出す');
  assert.equal(run(['Oracle', 'X', resultPath, tmp, repo]).status, 2, '表にない DB の種類は 2');
  assert.equal(run(['SQLite', 'X', resultPath, tmp, path.join(tmp, 'none')]).status, 2, 'フォルダでないアプリのリポジトリのパスは 2');
  assert.equal(run(['SQLite', 'E2E_TEST_READ_DB_URL', resultPath, tmp, repo, "role = 'x'; DELETE FROM users"], { E2E_TEST_READ_DB_URL: path.join(tmp, 'x.sqlite') }).status, 1, '形の違う条件は、接続の前に 1');
  assert.equal(run([]).status, 2, '引数がないときは 2');

  // 問い合わせの文
  const q = buildQuery('PostgreSQL', db, "status <> 'x' AND role = 'it''s'", columns);
  assert.equal(q.sql, 'SELECT "login_id" AS "id", "role" AS "permission", "store" AS "belong", "status" AS "status" FROM "users" WHERE "status" <> $1 AND "role" = $2 ORDER BY "login_id"', '列の対応の列だけを選び、PostgreSQL は $1 から番号のプレースホルダを使う');
  assert.deepEqual(q.params, ['x', "it's"], '条件の値をプレースホルダの値として渡す');
  const m = buildQuery('MySQL', db, "status = 'active'", columns);
  assert.ok(m.sql.startsWith('SELECT `login_id` AS `id`') && m.sql.includes('WHERE `status` = ?'), 'MySQL は ` で名前を囲み、? を使う');
  assert.ok(buildQuery('SQLite', db, "status = 'active'", columns).sql.includes('WHERE "status" = ?'), 'SQLite は ? を使う');
  assert.deepEqual(buildQuery('SQLite', db, '', columns).params, [], '条件がないときは値を渡さない');
  assert.deepEqual(parseCondition("role <> 'system'"), [{ column: 'role', op: '<>', value: 'system' }], '条件を列の名前と比べ方と値の組にする');
  assert.throws(() => buildQuery('SQLite', { ...db, columns: { id: 'login_id', permission: 'password_hash' } }, '', [...columns, 'password_hash']), 'パスワードの列は選ばない');
  assert.throws(() => buildQuery('SQLite', db, "password_hash = 'x'", [...columns, 'password_hash']), '条件にパスワードの列を使わない');
  assert.throws(() => buildQuery('SQLite', db, "email = 'x'", columns), '表の列の一覧にない条件の列を断る');
  assert.throws(() => buildQuery('SQLite', { ...db, columns: { id: 'email', permission: 'role' } }, '', columns), '表の列の一覧にない選ぶ列を断る');
  assert.throws(() => buildQuery('SQLite', db, "role = 'x'; DELETE FROM users", columns), '条件の後ろの別の文を断る');
  assert.throws(() => buildQuery('SQLite', db, '1=1', columns), '列の名前と値の組でない条件を断る');
  assert.throws(() => buildQuery('SQLite', db, "role = 'x' OR role = 'y'", columns), 'AND でない組のつなぎを断る');
  assert.throws(() => buildQuery('SQLite', { ...db, table: 'users x' }, '', columns), '形の違う表の名前を断る');
  assert.equal(kindOf('postgresql'), 'PostgreSQL', 'DB の種類は大文字と小文字を区別しない');

  // 有効な行の数え方
  const rows = Array.from({ length: LIMIT + 1 }, (_, i) => ({ id: `u${i}`, permission: 'clerk', belong: null, assignments: null, status: 'active' }));
  assert.equal(activeRows([...rows, { id: 'gone', permission: 'clerk', status: 'deleted' }], db.inactiveValues, q.sql).length, LIMIT + 1, '無効の状態の値の行を除いて数える');
  assert.ok(activeRows(rows.slice(0, LIMIT), db.inactiveValues, q.sql).length <= LIMIT, '200 行は上限の中');

  // ドライバがあるときだけ、SQLite で流す
  let Database = null;
  try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
  if (!Database) {
    console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、users-table.sql を読み込んだ SQLite で流すケース(3 行と 201 行)を飛ばした');
  } else {
    const file = path.join(tmp, 'app.sqlite');
    const d = new Database(file);
    d.exec(fs.readFileSync(path.join(here, '見本', 'users-table.sql'), 'utf8'));
    d.close();
    const ok = run(['SQLite', 'E2E_TEST_READ_DB_URL', resultPath, tools, repo], { E2E_TEST_READ_DB_URL: file });
    assert.equal(ok.status, 0, '見本の表は 0 で終わる');
    const out = JSON.parse(fs.readFileSync(path.join(tmp, 'DB の利用者の行.json'), 'utf8'));
    assert.deepEqual(out.rows.map((x) => x.id), ['db-only-auditor', 'kita-clerk'], 'ロックの行を除いて読む');
    assert.ok(out.rows.every((x) => !Object.keys(x).some((k) => /pass|hash/i.test(k))), 'パスワードの列を持たない');
    const big = new Database(file);
    const ins = big.prepare("INSERT INTO users VALUES (?, 'clerk', NULL, 'active', 'h')");
    for (let i = 0; i < LIMIT; i += 1) ins.run(`bulk-${String(i).padStart(3, '0')}`);
    big.close();
    const over = run(['SQLite', 'E2E_TEST_READ_DB_URL', resultPath, tools, repo], { E2E_TEST_READ_DB_URL: file });
    assert.equal(over.status, 0, '有効な行が 200 行を超え、問い合わせの条件がないときは、止めずに 0');
    const skipped = JSON.parse(fs.readFileSync(path.join(tmp, 'DB の利用者の行.json'), 'utf8'));
    assert.deepEqual(skipped.rows, [], '200 行を超え、条件がないときは、行を書かない');
    assert.ok(skipped.notRead.reason.includes('上限') && skipped.notRead.fix.includes('問い合わせの条件'), 'DB を読まなかった理由と、条件を足す直し方を書く');
    assert.equal(run(['SQLite', 'E2E_TEST_READ_DB_URL', resultPath, tools, repo, "status = 'active'"], { E2E_TEST_READ_DB_URL: file }).status, 1, '問い合わせの条件で絞っても 200 行を超えるときは 1');
  }
  console.log('read-db-users.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
