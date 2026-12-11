#!/usr/bin/env node
// 目的: 利用者の情報が別の表に分かれ、権限の列を持つ表の行が多い DB に向けて、read-db-users.mjs の buildQuery が、ファイルから集めた ID を ID の列の IN とプレースホルダ(PostgreSQL は続きの番号、MySQL と SQLite は ?)で絞る条件を、問い合わせの条件のあとに付け、ID の値を問い合わせの文に埋めないことと、overLimitFix が、使える列(秘密の値の列を除く)と条件の例を持つ直し方を作ることを、DB のドライバなしで確かめる。
// 引数: なし
// 読むもの: 1 つ上の read-db-users.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { buildQuery, overLimitFix, OVER_LIMIT } from '../read-db-users.mjs';

const db = { table: 'members', columns: { id: 'login_name', permission: 'access', status: 'state' }, inactiveValues: ['deleted'] };
const columns = ['access', 'login_name', 'pw_hash', 'state'];

const pg = buildQuery('PostgreSQL', db, "state <> 'locked'", columns, ['kita-clerk', "o'neil"]);
assert.ok(pg.sql.includes(`WHERE "state" <> $1 AND "login_name" IN ($2, $3)`), `PostgreSQL は、問い合わせの条件のあとに、続きの番号のプレースホルダで ID を絞る(${pg.sql})`);
assert.deepEqual(pg.params, ['locked', 'kita-clerk', "o'neil"], '条件の値と ID を、この順にプレースホルダの値として渡す');
assert.ok(!pg.sql.includes('kita-clerk') && !pg.sql.includes("o'neil"), 'ID の値を問い合わせの文に埋めない');

const lite = buildQuery('SQLite', db, '', columns, ['a', 'b']);
assert.ok(lite.sql.includes(`WHERE "login_name" IN (?, ?)`), `SQLite は ? で ID を絞る(${lite.sql})`);
const my = buildQuery('MySQL', db, '', columns, ['a']);
assert.ok(my.sql.includes('WHERE `login_name` IN (?)'), `MySQL は ID の列を逆引用符で囲み、? で絞る(${my.sql})`);
assert.ok(!buildQuery('SQLite', db, '', columns).sql.includes(' IN '), 'ID を渡さないときは絞らない');

const fix = overLimitFix(db, columns);
assert.ok(fix.startsWith(OVER_LIMIT.fix), '直し方は、問い合わせの条件を足す直し方で始まる');
assert.ok(fix.includes('表 members の使える列: access、login_name、state'), `直し方は、秘密の値の列を除いた使える列を持つ(${fix})`);
assert.ok(fix.includes("条件の例: state <> '<除く値>'"), '直し方は、状態の列を使った条件の例を持つ');
assert.ok(overLimitFix({ table: 't', columns: { id: 'id', permission: 'role' } }, ['id', 'role']).includes("条件の例: role <> '<除く値>'"), '状態の列がないときは、権限の列で条件の例を作る');
console.log('read-db-users-ids.test.mjs: すべて合格');
