#!/usr/bin/env node
// 目的: read-db-catalog.mjs が DB のカタログから秘密の値の列を除いた表と列の一覧を書き(パスワードを表す語の列を持つ表だけに hasPasswordColumn を立て、名前の一部に pass を持つだけの列では立てない)、その一覧を閉じた選択肢に足して、利用者の表の定義を持たないリポジトリでも DB の行とファイルの行を合わせた一覧ができることと、利用者の表が 1 つに決まらないときに、止めずにファイルのアカウントだけで進み、DB を読まなかった理由が一覧と HTML に出ることと、有効な行が 200 件を超えて問い合わせの条件がないときに、ファイルから集めた ID だけを ID の列で絞って読み直し、ファイルのアカウントがなければ、使える列と条件の例を持つ直し方を書くことを、架空の値で確かめる。ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)に better-sqlite3 があるときだけ、SQLite の見本の DB で流す
// 引数: なし
// 読むもの: 1 つ上の read-db-catalog.mjs、check-collected-accounts.mjs、read-db-users.mjs、merge-accounts.mjs、build-outputs.mjs、ツールのフォルダの better-sqlite3(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のアプリのリポジトリと SQLite の見本の DB。終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tablesOfCatalog, pgName } from '../read-db-catalog.mjs';
import { isPasswordColumn } from '../list-account-files.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..');
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-catalog-test-'));
// 親の環境の同じ名前の変数を消してから、ケースの値だけを入れる
const env = (extra) => { const e = { ...process.env }; delete e.E2E_TEST_READ_DB_URL; return { ...e, ...extra }; };
const run = (script, args, extraEnv = {}) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', env: env(extraEnv) });
const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
try {
  // カタログの組から一覧を作る(DB に接続しない形)
  assert.deepEqual(tablesOfCatalog([{ table: 'members', column: 'login_name' }, { table: 'members', column: 'pw_hash' }, { table: 'members', column: 'api_token' }, { table: 'x y', column: 'a' }]), [{ table: 'members', columns: ['login_name'], hasPasswordColumn: true }], '秘密の値の列と形の違う名前を除き、パスワードかハッシュの列を持つ表は列の名前を出さずに hasPasswordColumn を true にする');
  assert.deepEqual(tablesOfCatalog([{ table: 'stores', column: 'name' }]), [{ table: 'stores', columns: ['name'] }], '秘密の値の列を持たない表は hasPasswordColumn を持たない');
  assert.deepEqual(tablesOfCatalog([{ table: 'profiles', column: 'login_id' }, { table: 'profiles', column: 'api_token' }]), [{ table: 'profiles', columns: ['login_id'] }], 'トークンの列だけを持つ表は、列を除き、hasPasswordColumn を持たない');
  // 名前の一部に pass を持つだけの、パスワードでない列(合格のフラグ、旅券の番号、方位)だけを持つ表は、hasPasswordColumn を持たない
  assert.deepEqual(tablesOfCatalog(['login_id', 'passed_flag', 'passport_no', 'compass_dir', 'bypassCount'].map((column) => ({ table: 'members', column }))).map((t) => t.hasPasswordColumn), [undefined], 'パスワードでない列だけを持つ表は、hasPasswordColumn を持たない');
  for (const c of ['password', 'password_hash', 'encrypted_password', 'passwd', 'pwd', 'pass', 'pw_hash', 'passwordDigest', 'login_pass', 'password2', 'HTTPPassword', 'user-password', 'PASSWORDHASH', 'userpassword']) assert.equal(isPasswordColumn(c), true, `${c} はパスワードの列`);
  for (const c of ['passed_flag', 'passport_no', 'compass_dir', 'bypassCount', 'passage', 'api_token', 'hash_tag', 'pass1_score']) assert.equal(isPasswordColumn(c), false, `${c} はパスワードの列でない`);
  assert.equal(pgName('public', 'members'), 'members', 'public の表は名前だけ');
  assert.equal(pgName('auth', 'users'), 'auth.users', 'ほかのスキーマの表は「<スキーマ>.<表>」');
  assert.equal(run('read-db-catalog.mjs', []).status, 2, '引数がないときは 2');
  assert.equal(run('read-db-catalog.mjs', ['Oracle', 'X', tools, tmp]).status, 2, '表にない DB の種類は 2');
  assert.equal(run('read-db-catalog.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', tools, tmp]).status, 1, '環境変数がないときは 1');

  // 架空のアプリのリポジトリ。SQL のファイルは利用者の表の定義を持たず、fixture がアカウントの行を持つ
  const repo = path.join(tmp, 'app');
  put('app/db/schema.sql', 'CREATE TABLE orders (id INTEGER PRIMARY KEY, item TEXT);\n');
  put('app/tests/fixtures/accounts.json', '{\n  "users": [\n    { "loginId": "file-only-clerk", "role": "clerk" },\n    { "loginId": "shared-user", "role": "viewer" }\n  ]\n}\n');
  const fileAccounts = [
    { id: 'file-only-clerk', permission: 'clerk', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'tests/fixtures/accounts.json', line: 3, quote: '"loginId": "file-only-clerk", "role": "clerk"' }] },
    { id: 'shared-user', permission: 'viewer', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'tests/fixtures/accounts.json', line: 4, quote: '"loginId": "shared-user", "role": "viewer"' }] },
  ];
  const db = { table: 'app_members', columns: { id: 'login_name', permission: 'access', belong: null, assignments: null, status: 'status' }, inactiveValues: ['deleted'] };

  let Database = null;
  try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
  if (!Database) {
    console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、SQLite の見本の DB で流すケース(カタログから選ぶ、利用者の表が 2 つ、200 件を超える)を飛ばした');
  } else {
    const makeDb = (name, sql) => { const f = path.join(tmp, name); const d = new Database(f); d.exec(sql); d.close(); return f; };
    const members = 'CREATE TABLE app_members (login_name TEXT PRIMARY KEY, access TEXT, status TEXT, secret_hash TEXT);\n'
      + "INSERT INTO app_members VALUES ('shared-user', 'viewer', 'active', 'h1'), ('db-only-admin', 'admin', 'active', 'h2'), ('gone-user', 'clerk', 'deleted', 'h3');\n";

    // 1. カタログから表と列を選び、DB の行とファイルの行を合わせた一覧ができる
    const one = path.join(tmp, 'one');
    fs.mkdirSync(one);
    const dbFile = makeDb('one.sqlite', members);
    const cat = run('read-db-catalog.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', tools, one], { E2E_TEST_READ_DB_URL: dbFile });
    assert.equal(cat.status, 0, 'カタログを読むと 0');
    const catalog = readJson(path.join(one, 'DB の表と列の一覧.json'));
    assert.deepEqual(catalog.tables, [{ table: 'app_members', columns: ['access', 'login_name', 'status'], hasPasswordColumn: true }], 'カタログの表と列を、秘密の値の列を除いて書く');
    fs.writeFileSync(path.join(one, '集めたアカウントの結果.json'), JSON.stringify({ accounts: fileAccounts, db }));
    const chk = run('check-collected-accounts.mjs', [path.join(one, '集めたアカウントの結果.json'), repo]);
    assert.equal(chk.status, 0, `カタログの表を選んだ結果は確かめに合う(${chk.stderr})`);
    const noCat = path.join(tmp, 'no-catalog');
    fs.mkdirSync(noCat);
    fs.writeFileSync(path.join(noCat, '集めたアカウントの結果.json'), JSON.stringify({ accounts: fileAccounts, db }));
    assert.equal(run('check-collected-accounts.mjs', [path.join(noCat, '集めたアカウントの結果.json'), repo]).status, 1, 'カタログの一覧がないと、SQL のファイルにない表は選べない');
    const rd = run('read-db-users.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', path.join(one, '集めたアカウントの結果.json'), tools, repo], { E2E_TEST_READ_DB_URL: dbFile });
    assert.equal(rd.status, 0, `カタログの表から DB の行を読む(${rd.stderr})`);
    assert.equal(run('merge-accounts.mjs', [one, '--at', '2026-01-01 09:00']).status, 0, 'まとめは 0');
    const list1 = readJson(path.join(one, '集めたアカウントの一覧.json'));
    assert.deepEqual(list1.accounts.map((a) => a.id), ['db-only-admin', 'file-only-clerk', 'shared-user'], 'DB の行とファイルの行を合わせ、無効の行を除く');
    assert.equal(list1.scope.dbNotRead, null, 'DB を読んだときは、読まなかった理由を持たない');

    // 2. カタログに利用者の表が 2 つあり決まらないときは、ファイルのアカウントだけで進み、理由が出る
    const two = path.join(tmp, 'two');
    fs.mkdirSync(two);
    const twoDb = makeDb('two.sqlite', `${members}CREATE TABLE staff_accounts (staff_login TEXT, staff_role TEXT);\nINSERT INTO staff_accounts VALUES ('staff-a', 'admin');\n`);
    assert.equal(run('read-db-catalog.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', tools, two], { E2E_TEST_READ_DB_URL: twoDb }).status, 0, '2 つの表のカタログを読む');
    assert.deepEqual(readJson(path.join(two, 'DB の表と列の一覧.json')).tables.map((t) => t.table), ['app_members', 'staff_accounts'], 'カタログに 2 つの表がある');
    fs.writeFileSync(path.join(two, '集めたアカウントの結果.json'), JSON.stringify({ accounts: fileAccounts, db: null, dbNotRead: '利用者の表が 2 つ以上あり 1 つに決まらない' }));
    const chk2 = run('check-collected-accounts.mjs', [path.join(two, '集めたアカウントの結果.json'), repo]);
    assert.equal(chk2.status, 0, `DB を読まない結果は確かめに合う(${chk2.stderr})`);
    assert.ok(chk2.stdout.includes('DB を読まなかった理由: 利用者の表が 2 つ以上あり 1 つに決まらない'), '確かめの出力に、DB を読まなかった理由が出る');
    const mg2 = run('merge-accounts.mjs', [two, '--at', '2026-01-01 09:00']);
    assert.equal(mg2.status, 0, 'ファイルのアカウントだけでまとめは 0');
    assert.equal(JSON.parse(mg2.stdout).dbNotRead.reason, '利用者の表が 2 つ以上あり 1 つに決まらない', 'まとめの出力の要約に、DB を読まなかった理由が出る');
    const list2 = readJson(path.join(two, '集めたアカウントの一覧.json'));
    assert.deepEqual(list2.accounts.map((a) => a.id), ['file-only-clerk', 'shared-user'], 'ファイルのアカウントだけの一覧');
    assert.equal(list2.scope.dbNotRead.reason, '利用者の表が 2 つ以上あり 1 つに決まらない', '一覧が、DB を読まなかった理由を持つ');
    assert.ok(list2.scope.dbNotRead.fix.length > 0, '一覧が、直し方を持つ');
    assert.equal(run('build-outputs.mjs', [path.join(two, '集めたアカウントの一覧.json'), path.join(two, 'out')]).status, 0, 'HTML を作る');
    assert.ok(fs.readFileSync(path.join(two, 'out', 'info', '既存のアカウント.html'), 'utf8').includes('DB: 読まなかった(利用者の表が 2 つ以上あり 1 つに決まらない)'), 'HTML の読んだ範囲に、DB を読まなかった理由が出る');
    // ファイルのアカウントもないときは、止める
    fs.writeFileSync(path.join(two, '0件.json'), JSON.stringify({ accounts: [], db: null, dbNotRead: '利用者の表が 2 つ以上あり 1 つに決まらない' }));
    assert.equal(run('check-collected-accounts.mjs', [path.join(two, '0件.json'), repo]).status, 1, 'ファイルのアカウントも DB の対応もないときは 1');
    fs.writeFileSync(path.join(two, '理由が選択肢にない.json'), JSON.stringify({ accounts: fileAccounts, db: null, dbNotRead: 'たぶんない' }));
    assert.equal(run('check-collected-accounts.mjs', [path.join(two, '理由が選択肢にない.json'), repo]).status, 1, '選択肢にない理由は 1');

    // 3. 有効な行が 200 件を超え、問い合わせの条件がないときは、ファイルから集めた ID だけを ID の列で絞って読み直す。ファイルのアカウントがないときは、止めずに進み、使える列と条件の例を持つ直し方が出る
    const big = path.join(tmp, 'big');
    fs.mkdirSync(big);
    const rows = Array.from({ length: 201 }, (_, i) => `('bulk-${String(i).padStart(3, '0')}', 'clerk', 'active', 'h')`).join(', ');
    const bigDb = makeDb('big.sqlite', `CREATE TABLE app_members (login_name TEXT PRIMARY KEY, access TEXT, status TEXT, secret_hash TEXT);\nINSERT INTO app_members VALUES ${rows};\n`);
    assert.equal(run('read-db-catalog.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', tools, big], { E2E_TEST_READ_DB_URL: bigDb }).status, 0, '200 件を超える表のカタログを読む');
    fs.writeFileSync(path.join(big, '集めたアカウントの結果.json'), JSON.stringify({ accounts: fileAccounts, db }));
    assert.equal(run('check-collected-accounts.mjs', [path.join(big, '集めたアカウントの結果.json'), repo]).status, 0, '結果は確かめに合う');
    const rd3 = run('read-db-users.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', path.join(big, '集めたアカウントの結果.json'), tools, repo], { E2E_TEST_READ_DB_URL: bigDb });
    assert.equal(rd3.status, 0, '200 件を超え、問い合わせの条件がないときも 0');
    const idRows = readJson(path.join(big, 'DB の利用者の行.json'));
    assert.ok(/"login_name" IN \(\?, \?\)/.test(idRows.query), `ファイルから集めた 2 つの ID を、ID の列の IN とプレースホルダで絞って読み直す(${idRows.query})`);
    assert.ok(!idRows.query.includes('shared-user') && !idRows.query.includes('file-only-clerk'), 'ID の値を問い合わせの文に埋めない');
    assert.equal(idRows.notRead, undefined, 'ID で絞って読めたときは、DB を読まなかった理由を持たない');
    // ID で絞った行は 0 行(見本の DB は bulk の行だけを持つ)なので、一覧はファイルのアカウントだけになる
    const big2 = path.join(tmp, 'big2');
    fs.mkdirSync(big2);
    fs.copyFileSync(path.join(big, 'DB の表と列の一覧.json'), path.join(big2, 'DB の表と列の一覧.json'));
    fs.writeFileSync(path.join(big2, '集めたアカウントの結果.json'), JSON.stringify({ accounts: [], db }));
    assert.equal(run('check-collected-accounts.mjs', [path.join(big2, '集めたアカウントの結果.json'), repo]).status, 0, 'ファイルのアカウントがなく DB の対応を持つ結果は確かめに合う');
    assert.equal(run('read-db-users.mjs', ['SQLite', 'E2E_TEST_READ_DB_URL', path.join(big2, '集めたアカウントの結果.json'), tools, repo], { E2E_TEST_READ_DB_URL: bigDb }).status, 0, 'ファイルのアカウントがなく 200 件を超えるときは、止めずに 0');
    const notRead = readJson(path.join(big2, 'DB の利用者の行.json')).notRead;
    assert.ok(notRead.reason.includes('200 件を超え'), 'DB を読まなかった理由を持つ');
    assert.ok(notRead.fix.includes('問い合わせの条件を足した') && notRead.fix.includes('使える列: access、login_name、status') && notRead.fix.includes("条件の例: status <> '<除く値>'"), `直し方が、使える列(秘密の値の列を除く)と条件の例を持つ(${notRead.fix})`);
  }
  console.log('read-db-catalog.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
