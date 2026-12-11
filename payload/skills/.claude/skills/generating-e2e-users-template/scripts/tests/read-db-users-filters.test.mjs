#!/usr/bin/env node
// 目的: read-db-users.mjs の buildQuery と buildCountQuery が、列の対応の削除のフラグ(deletedFlag)と有効期間の開始と終わり(validFrom、validTo)の列で、削除済みの行と期間の外の行を、件数を数える問い合わせと行を読む問い合わせの両方で同じく除くことを、問い合わせの文と、Node に入っている node:sqlite で流した結果で確かめる
// 引数: なし
// 読むもの: 1 つ上の read-db-users.mjs
// 書くもの: なし(SQLite は記憶の中の DB を使う)
// 終了コード: 0 はすべて合格(node:sqlite がないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { buildQuery, buildCountQuery, buildTableCountQuery, todayText, nowText } from '../read-db-users.mjs';

const columns = ['login_id', 'role', 'status', 'del_flg', 'valid_from', 'valid_to'];
const db = { table: 'users', columns: { id: 'login_id', permission: 'role', status: 'status', deletedFlag: 'del_flg', validFrom: 'valid_from', validTo: 'valid_to' }, inactiveValues: ['deleted'] };

const q = buildQuery('PostgreSQL', db, '', columns);
assert.ok(q.sql.includes(`("del_flg" IS NULL OR LOWER(CAST("del_flg" AS TEXT)) NOT IN ('1', 'true', 't'))`), `行を読む問い合わせが、削除のフラグで除く(${q.sql})`);
assert.ok(q.sql.includes('("valid_from" IS NULL OR CAST("valid_from" AS TEXT) <= $1)') && q.sql.includes('("valid_to" IS NULL OR CAST("valid_to" AS TEXT) >= $2)'), `行を読む問い合わせが、有効期間を字にして、実行した日時と比べて除く(${q.sql})`);
assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(q.params[0]) && q.params[1] === todayText(), `今の日時と今日の日付をプレースホルダで渡す(${q.params})`);
assert.ok(!/AS "deletedFlag"|AS "validFrom"|AS "validTo"/.test(q.sql), '絞る条件の列は、選ぶ列に入れない');
const c = buildCountQuery('PostgreSQL', db, "role = 'clerk'", columns);
assert.ok(c.sql.includes('"role" = $1') && c.sql.includes('CAST("valid_from" AS TEXT) <= $2') && c.sql.includes('CAST("valid_to" AS TEXT) >= $3') && c.sql.includes('NOT IN ($4)'), `件数を数える問い合わせも、同じ条件で除き、プレースホルダの番号が続く(${c.sql})`);
assert.deepEqual([c.params[0], c.params[3]], ['clerk', 'deleted'], '条件の値、期間の値、無効の状態の値の順に渡す');
assert.ok(buildCountQuery('MySQL', db, '', columns).sql.includes('LOWER(CAST(`del_flg` AS CHAR))'), 'MySQL は CHAR に変えて比べる');
const t = buildTableCountQuery('SQLite', db, "role = 'clerk'", columns);
assert.equal(t.sql, 'SELECT COUNT(*) AS "n", COUNT(DISTINCT "login_id") AS "p" FROM "users" WHERE "role" = ?', `絞る前の行の数と利用者の数は、問い合わせの条件だけで数える(${t.sql})`);
assert.ok(nowText().startsWith(todayText()), '今の日時は今日の日付で始まる');
assert.throws(() => buildQuery('SQLite', { ...db, columns: { ...db.columns, deletedFlag: 'no_such' } }, '', columns), '表の列の一覧にない削除のフラグの列は投げる');
const pt = buildQuery('SQLite', { ...db, columns: { id: 'login_id', permission: null, deletedFlag: 'del_flg' }, permissionTable: { table: 'user_roles', idColumn: 'user_id', userIdColumn: 'login_id', permissionColumn: 'role_name' } }, '', columns, [], ['user_id', 'role_name']);
assert.ok(pt.sql.includes('"u"."del_flg"'), `権限の表をつなぐときは、利用者の表の別名を付ける(${pt.sql})`);

let sqlite = null;
try { sqlite = await import('node:sqlite'); } catch { sqlite = null; }
if (!sqlite) console.log('飛ばした: node:sqlite がないので、SQLite で流す確かめ');
else {
  const d = new sqlite.DatabaseSync(':memory:');
  d.exec('CREATE TABLE users (login_id TEXT, role TEXT, status TEXT, del_flg INTEGER, valid_from TEXT, valid_to TEXT)');
  const ins = d.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)');
  ins.run('live', 'clerk', 'active', 0, '2000-01-01', null);
  ins.run('flag-null', 'clerk', null, null, null, null);
  ins.run('deleted-flag', 'clerk', 'active', 1, null, null);
  ins.run('ended', 'clerk', 'active', 0, '2000-01-01', '2001-12-31');
  ins.run('future', 'clerk', 'active', 0, '2999-01-01', null);
  ins.run('ends-later', 'clerk', 'active', 0, '2000-01-01 09:00:00', '2999-12-31');
  ins.run('status-deleted', 'clerk', 'deleted', 0, null, null);
  const s = buildQuery('SQLite', db, '', columns);
  const ids = d.prepare(s.sql).all(...s.params).map((r) => r.id);
  assert.deepEqual(ids.sort(), ['ends-later', 'flag-null', 'live', 'status-deleted'], `削除のフラグが 1 の行と期間の外の行を除き、状態の値で除く行は残す(状態は activeRows が除く)(${ids})`);
  const n = buildCountQuery('SQLite', db, '', columns);
  assert.equal(Number(d.prepare(n.sql).get(...n.params).n), 3, '件数は、削除のフラグと期間と状態の値の 3 つで除いた行の数');
  // 有効期間ごとに同じ利用者が 2 行ある表では、絞る前の行の数と利用者の数が合わない
  ins.run('live', 'clerk', 'active', 0, '1990-01-01', '1999-12-31');
  const tc = buildTableCountQuery('SQLite', db, '', columns);
  const got = d.prepare(tc.sql).get(...tc.params);
  assert.deepEqual([Number(got.n), Number(got.p)], [8, 7], `絞る前の行の数 8 と利用者の数 7 を数える(${JSON.stringify(got)})`);
  d.close();
}
console.log('read-db-users-filters.test.mjs: すべて合格');
