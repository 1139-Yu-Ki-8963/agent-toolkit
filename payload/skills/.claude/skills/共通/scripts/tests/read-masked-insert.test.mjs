#!/usr/bin/env node
// 目的: read-masked.mjs が、SQL の INSERT のパスワードの値を、形によらず伏せることを、架空の値で確かめる。1 行の INSERT(値の組が 1 つと 2 つ以上、パスワードの列が先頭と先頭でない、password_hash の列、長い列名)、値の組が次の行に続く INSERT、列の並びを持たない INSERT(同じファイルか、同じ呼び出しのほかのファイルの CREATE TABLE で列の位置を決める。表の定義がないときは、その INSERT の値をすべて伏せ、ほかのファイルには広げない)、行の分け方(VALUES が次の行、列の並びが行をまたぐ、値の組が行をまたぐ、間にコメント)、INSERT ... SELECT、'' を持つ値、pass_word の列、スキーマ付きの表の定義のどれでも、パスワードを伏せ、表の定義があるときは ID を伏せない。パスワードの列を持たない INSERT、ログインする人の表でない表の INSERT、1 行に 2 つあるほかの表の INSERT、コメントの中の INSERT は伏せない
// 引数: なし
// 読むもの: 1 つ上の read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskLines, MASK } from '../../../共通/scripts/read-masked.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/read-masked.mjs');
const M = MASK;
const masked = (text) => maskLines(text).lines;

// 1 行の INSERT
assert.equal(masked("INSERT INTO users (login_id, password) VALUES ('extra-user', 'Sentinel-Pw-A1');")[0], `INSERT INTO users (login_id, password) VALUES ('extra-user', '${M}');`, '1 行の INSERT は、パスワードを伏せ、ID を伏せない');
assert.equal(masked("INSERT INTO users (login_id, password) VALUES ('u-one', 'Sentinel-Pw-B1'), ('u-two', 'Sentinel-Pw-B2');")[0], `INSERT INTO users (login_id, password) VALUES ('u-one', '${M}'), ('u-two', '${M}');`, '値の組が 2 つの行は、どの組のパスワードも伏せる');
assert.equal(masked("INSERT INTO users (password, login_id) VALUES ('Sentinel-Pw-C1', 'u-three');")[0], `INSERT INTO users (password, login_id) VALUES ('${M}', 'u-three');`, 'パスワードの列が先頭でも伏せる');
assert.equal(masked("INSERT INTO users (login_id, name, password_hash) VALUES ('u-four', 'Name', 'Sentinel-H1');")[0], `INSERT INTO users (login_id, name, password_hash) VALUES ('u-four', 'Name', '${M}');`, 'password_hash の列も伏せる');
assert.equal(masked("INSERT INTO users (login_id, password, display_name, role_name, team_name) VALUES ('u-long', 'Sentinel-Pw-L1', 'Long Name', 'viewer', 'team');")[0], `INSERT INTO users (login_id, password, display_name, role_name, team_name) VALUES ('u-long', '${M}', 'Long Name', 'viewer', 'team');`, '列名が長くても伏せる');
assert.equal(masked("INSERT INTO stores (id, name) VALUES (1, 'north');")[0], "INSERT INTO stores (id, name) VALUES (1, 'north');", 'パスワードの列を持たない INSERT は伏せない');

// 値の組が次の行に続く INSERT
const multi = masked(["INSERT INTO users (login_id, password) VALUES", "  ('kita-clerk', 'Sentinel-Pw-D1'),", "  ('minami-a', 'Sentinel-Pw-D2');", "SELECT 'after';"].join('\n'));
assert.deepEqual(multi.slice(1), [`  ('kita-clerk', '${M}'),`, `  ('minami-a', '${M}');`, "SELECT 'after';"], '値の組が次の行に続く INSERT は、どの行のパスワードも伏せ、; のあとの行は伏せない');
assert.deepEqual(masked(["INSERT INTO stores (id, name) VALUES", "  (1, 'north');"].join('\n')), ['INSERT INTO stores (id, name) VALUES', "  (1, 'north');"], '次の行に続く INSERT でも、パスワードの列がなければ伏せない');

// 列の並びを持たない INSERT(同じファイルの CREATE TABLE で列の位置を決める)
const withDef = masked(['CREATE TABLE users (', '  login_id TEXT PRIMARY KEY,', '  password TEXT', ');', "INSERT INTO users VALUES ('u-five', 'Sentinel-Pw-E1');"].join('\n'));
assert.equal(withDef[4], `INSERT INTO users VALUES ('u-five', '${M}');`, '列の並びを持たない INSERT は、同じファイルの表の定義で、パスワードの列だけを伏せる');
// 表の定義がないときは、その INSERT の値をすべて伏せ、ほかの行の同じ ID には広げない
const noDef = masked(["INSERT INTO members VALUES ('u-seven', 'Sentinel-Pw-G1');", 'role: u-seven'].join('\n'));
assert.deepEqual(noDef, [`INSERT INTO members VALUES ('${M}', '${M}');`, 'role: u-seven'], '表の定義がないときは、その INSERT の値をすべて伏せ、ほかの行の ID は伏せない');

// 行の分け方によらず、文ごとに読んで伏せる
const forms = masked([
  "INSERT INTO users (login_id, password)",
  "VALUES ('k1', 'Sentinel-Pw-K1');",
  'INSERT INTO users (',
  '  login_id,',
  '  password',
  ') VALUES',
  "  ('k2', 'Sentinel-Pw-K2');",
  'INSERT INTO users (login_id, password) VALUES (',
  "  'k4',",
  "  'Sentinel-Pw-K4'",
  ');',
  'INSERT INTO users (login_id, password) VALUES',
  '  -- comment',
  "  ('k5', 'Sentinel-Pw-K5');",
  "INSERT INTO users (login_id, password) SELECT 'k7', 'Sentinel-Pw-K7';",
  "INSERT INTO users (login_id, password) VALUES ('q1', 'It''s-Sentinel-Q1');",
  "INSERT INTO users (login_id, pass_word) VALUES ('q2', 'Sentinel-Pw-Q2');",
].join('\n'));
assert.ok(!forms.join('\n').includes('Sentinel'), `行の分け方、コメント、SELECT、'' を持つ値、pass_word の列のどれでも、パスワードを伏せる(${forms.join(' / ')})`);
for (const id of ["'k1'", "'k2'", "'k4'", "'k5'", "'k7'", "'q1'", "'q2'"]) assert.ok(forms.join('\n').includes(id), `ID ${id} は伏せない`);
// 1 行に 2 つの INSERT は、それぞれの文で決める。パスワードの列も表の定義もない、ログインする人の表でない表は伏せない
assert.equal(masked("INSERT INTO stores VALUES (1, 'north'); INSERT INTO accounts (login_id, password) VALUES ('k6', 'Sentinel-Pw-K6');")[0], `INSERT INTO stores VALUES (1, 'north'); INSERT INTO accounts (login_id, password) VALUES ('k6', '${M}');`, '1 行に 2 つの INSERT は、文ごとに決め、ほかの表の値を伏せない');
assert.equal(masked("INSERT INTO roles VALUES ('admin', 'Administrator');")[0], "INSERT INTO roles VALUES ('admin', 'Administrator');", 'ログインする人の表でない表は、列の並びも表の定義もなくても伏せない');
// コメントの中の INSERT は読まない
assert.deepEqual(masked(["-- insert into users values ('note-a', 'not-pw')", '/* INSERT INTO users (login_id, password) VALUES */', "('foo', 'bar');"].join('\n')), ["-- insert into users values ('note-a', 'not-pw')", '/* INSERT INTO users (login_id, password) VALUES */', "('foo', 'bar');"], 'コメントの中の INSERT と、そのあとの値の組は伏せない');
// スキーマ付きの表の定義と、引用符で囲んだ表の名前を、同じ表として扱う
assert.equal(masked(['CREATE TABLE public.accounts (login_id TEXT, password TEXT);', "INSERT INTO \"accounts\" VALUES ('k9', 'Sentinel-Pw-K9');"].join('\n'))[1], `INSERT INTO "accounts" VALUES ('k9', '${M}');`, 'スキーマ付きの表の定義でも、パスワードの列だけを伏せる');

// 2 回目のレビューで見つかった形: \ で終わる値のあとの文、E'' と N''、UNION ALL SELECT、INSERT の別の書き方、ON CONFLICT と UPDATE の SET、pg_dump の COPY、passphrase、|| のつなぎ
const more = masked([
  "INSERT INTO users (login_id, path_dir, password) VALUES ('p1', 'C:\\', 'Sentinel-Pw-P1');",
  "INSERT INTO users (login_id, password) VALUES ('p2', 'Sentinel-Pw-P2');",
  "INSERT INTO users (login_id, password) VALUES ('p3', E'Sentinel-Pw-P3'), ('p4', N'Sentinel-Pw-P4');",
  "INSERT INTO users (login_id, password) SELECT 'u1', 'Sentinel-Pw-U1' UNION ALL SELECT 'u2', 'Sentinel-Pw-U2';",
  "INSERT users (login_id, password) VALUES ('m1', 'Sentinel-Pw-M1');",
  "INSERT INTO users AS u (login_id, password) VALUES ('m2', 'Sentinel-Pw-M2');",
  "REPLACE INTO users (login_id, password) VALUES ('m3', 'Sentinel-Pw-M3');",
  "INSERT IGNORE INTO users (login_id, password) VALUE ('m4', 'Sentinel-Pw-M4');",
  "INSERT INTO users (login_id, password) OVERRIDING SYSTEM VALUE VALUES ROW('m5', 'Sentinel-Pw-M5');",
  "INSERT INTO users (login_id, password) VALUES ('m6', 'Sentinel-Pw-M6')",
  'ON CONFLICT (login_id) DO UPDATE SET',
  "  password = 'Sentinel-Pw-M7';",
  'UPDATE users SET password =',
  "  crypt('Sentinel-Pw-M8', gen_salt('bf')) WHERE login_id = 'm8';",
  'COPY public.users (login_id, password, role) FROM stdin;',
  'c1\tSentinel-Pw-C1\tadmin',
  'c2\t\\N\tviewer',
  '\\.',
  "INSERT INTO users (login_id, passphrase) VALUES ('m9', 'Sentinel-Pw-M9');",
  "INSERT INTO users (login_id, password) VALUES ('m10', 'Sentinel' || 'Pw-M10');",
].join('\n'));
assert.ok(!more.join('\n').includes('Sentinel'), `2 回目のレビューの形のどれでも、パスワードを伏せる(${more.filter((l) => l.includes('Sentinel')).join(' / ')})`);
for (const id of ["'p2'", "'p3'", "'p4'", "'u1'", "'u2'", "'m1'", "'m2'", "'m3'", "'m4'", "'m5'", "'m6'", "login_id = 'm8'", 'c1\t', "'m9'", "'m10'"]) assert.ok(more.join('\n').includes(id), `ID ${id} は伏せない`);
assert.ok(more.includes('c2\t\\N\tviewer'), 'COPY の \\N(値がない)は伏せない');
// 値の中の password の語で、ほかの値(権限、店の ID)を伏せず、ほかのファイルにも広げない
const words = masked(["INSERT INTO users (login_id, shop, password, role) VALUES ('shop-admin', 'password cafe', 'Sentinel-Pw-S1', 'admin');", "INSERT INTO shops (id, note) VALUES ('shop-1', 'password reset desk'), ('shop-2', 'x');", '| shop-admin | admin |'].join('\n'));
assert.deepEqual(words, [`INSERT INTO users (login_id, shop, password, role) VALUES ('shop-admin', 'password cafe', '${M}', 'admin');`, "INSERT INTO shops (id, note) VALUES ('shop-1', 'password reset desk'), ('shop-2', 'x');", '| shop-admin | admin |'], '値の中の password の語で、ほかの値を伏せない');

// 表の定義と seed が別のファイルのときも、同じ呼び出しで渡せば、パスワードの列だけを伏せる
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-masked-insert-test-'));
try {
  fs.writeFileSync(path.join(tmp, 'schema.sql'), 'CREATE TABLE users (login_id TEXT, password TEXT);\n');
  fs.writeFileSync(path.join(tmp, 'seed.sql'), "INSERT INTO users VALUES ('u-six', 'Sentinel-Pw-F1');\n");
  const r = spawnSync(process.execPath, [script, path.join(tmp, 'schema.sql'), path.join(tmp, 'seed.sql')], { encoding: 'utf8' });
  assert.equal(r.status, 0, 'read-masked.mjs は 0');
  assert.ok(r.stdout.includes(`INSERT INTO users VALUES ('u-six', '${M}');`) && !r.stdout.includes('Sentinel-Pw-F1'), `ほかのファイルの表の定義で、パスワードの列だけを伏せる(${r.stdout})`);
  console.log('read-masked-insert.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
