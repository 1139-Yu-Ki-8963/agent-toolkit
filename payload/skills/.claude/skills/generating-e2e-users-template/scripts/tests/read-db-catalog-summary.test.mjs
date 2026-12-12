#!/usr/bin/env node
// 目的: read-db-catalog.mjs の candidateTables と summaryOf が、表の名前か列の名前がログインする人を表す表だけを利用者の表の候補に選び(作った人や直した人を記録する regist_user_name のような列では選ばない)、表の件数と候補の件数と候補とその列の名前と表の名前の一覧のファイルのパスと全文のファイルのパスだけの要約を作ることと、候補が上限を超えるときは候補を出さないことと、すべての表の名前を、候補の表の名前の後ろに「 (候補)」を付けて 40 KB 以下で 1000 行以下のファイルに分けて書くことと、--tables が名前を挙げた表の列の名前だけを出すことを確かめる。ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)に better-sqlite3 があるときは、表のほとんどが候補になる SQLite の見本の DB で、全文のファイルを読まずに、表の名前の一覧と --tables で利用者の表と権限の表の列の名前を得られることも確かめる
// 引数: なし
// 読むもの: 1 つ上の read-db-catalog.mjs、ツールのフォルダの better-sqlite3(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { candidateTables, summaryOf, pickTables, CANDIDATE_LIMIT, NAMES_PREFIX, NAMES_BYTES, NAMES_LINES, CANDIDATE_MARK } from '../read-db-catalog.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'read-db-catalog.mjs');
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-catalog-summary-test-'));
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
try {
  const tables = [
    { table: 'orders', columns: ['id', 'item', 'regist_user_name'] },
    { table: 'app_members', columns: ['access', 'login_name'] },
    { table: 'auth.users', columns: ['id', 'status'] },
    { table: 'people_log', columns: ['note'] },
    { table: 'shops', columns: ['id', 'email'] },
    { table: 'invoices', columns: ['id', 'account_id', 'customer_email'] },
    { table: 'authors', columns: ['id', 'name'] },
  ];
  assert.deepEqual(candidateTables(tables).map((t) => t.table), ['app_members', 'auth.users', 'people_log', 'shops'], '表の名前の語か列の名前がログインする人を表す表を候補にし、regist_user_name、account_id、customer_email の列と authors の表では選ばない');
  const dir = path.join(tmp, 'unit');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, `${NAMES_PREFIX}099.txt`), 'old\n');
  const s = summaryOf(tables, '/tmp/x/DB の表と列の一覧.json', dir);
  assert.deepEqual(Object.keys(s), ['tableCount', 'candidateCount', 'candidates', 'nameFiles', 'fullList'], '要約は 5 つの欄だけを持つ');
  assert.equal(s.tableCount, 7, '要約は表の件数を持つ');
  assert.deepEqual(s.candidates[0], { table: 'app_members', columns: ['access', 'login_name'] }, '要約の候補は列の名前を持つ');
  assert.equal(fs.readFileSync(s.nameFiles[0], 'utf8'), `orders\napp_members ${CANDIDATE_MARK}\nauth.users ${CANDIDATE_MARK}\npeople_log ${CANDIDATE_MARK}\nshops ${CANDIDATE_MARK}\ninvoices\nauthors\n`, '表の名前の一覧は、すべての表の名前を持ち、候補に印を付ける');
  assert.ok(!fs.existsSync(path.join(dir, `${NAMES_PREFIX}099.txt`)), '前の回の表の名前の一覧を消す');
  assert.deepEqual(pickTables(tables, ['shops', 'nothing']), { tables: [{ table: 'shops', columns: ['id', 'email'] }], notFound: ['nothing'] }, '--tables は名前を挙げた表の列だけと、ない名前を返す');

  const many = Array.from({ length: 2000 }, (_, i) => ({ table: `b_m_account_${i}_b`, columns: ['login_id'] }));
  const sm = summaryOf(many, '/tmp/x.json', dir);
  assert.ok(sm.columnsOmitted === true && !('candidates' in sm) && sm.candidateCount === 2000, '候補が上限を超えるときは、候補を出さない');
  assert.ok(JSON.stringify(sm).length < 2000 + 200 * sm.nameFiles.length, '候補が多くても、要約は小さい');
  assert.ok(sm.nameFiles.length >= 2, '表の名前の一覧を 2 つ以上のファイルに分ける');
  for (const f of sm.nameFiles) {
    assert.ok(fs.statSync(f).size <= NAMES_BYTES, '分けたファイルは 40 KB 以下');
    assert.ok(fs.readFileSync(f, 'utf8').split('\n').length - 1 <= NAMES_LINES, '分けたファイルは 1000 行以下');
  }
  assert.equal(sm.nameFiles.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n')).length, 2000, '分けたファイルを合わせると、すべての表の名前になる');
  assert.ok(CANDIDATE_LIMIT === 30, '上限は 30');

  let Database = null;
  try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
  if (!Database) {
    console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、SQLite の見本の DB で流すケースを飛ばした');
  } else {
    // 表のほとんどが候補になる DB。どの表も監査の列 regist_user_name を持ち、半分の表の名前が account を持つ。権限の表 b_m_role_b は候補の名前を持たない
    const file = path.join(tmp, 'many.sqlite');
    const d = new Database(file);
    const audit = 'regist_user_name TEXT, update_user_name TEXT';
    for (let i = 0; i < 600; i += 1) d.exec(`CREATE TABLE b_m_${i % 2 ? 'account' : 'item'}_${i}_b (id INTEGER, ${Array.from({ length: 20 }, (_, k) => `col_${k} TEXT`).join(', ')}, ${audit});`);
    d.exec(`CREATE TABLE b_m_account_b (account_id INTEGER, login_id TEXT, status TEXT, ${audit});`);
    d.exec(`CREATE TABLE b_m_account_role_b (account_id INTEGER, role_id INTEGER, ${audit});`);
    d.exec(`CREATE TABLE b_m_role_b (role_id INTEGER, role_name TEXT, ${audit});`);
    d.close();
    const work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    const r = run(['SQLite', 'E2E_TEST_READ_DB_URL', tools, work], { E2E_TEST_READ_DB_URL: file });
    assert.equal(r.status, 0, `カタログを読むと 0(${r.stderr})`);
    const out = JSON.parse(r.stdout);
    assert.equal(out.tableCount, 603, '標準出力の要約は表の件数を持つ');
    assert.ok(out.columnsOmitted && out.candidateCount === 302, `監査の列では候補にしない(候補 ${out.candidateCount} 件)`);
    assert.ok(r.stdout.length < 1000, `標準出力は小さい(${r.stdout.length} 字)`);
    const names = out.nameFiles.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n'));
    assert.ok(names.includes(`b_m_account_b ${CANDIDATE_MARK}`) && names.includes('b_m_role_b'), '表の名前の一覧から、利用者の表と、候補でない権限の表を選べる');
    const t = run(['--tables', 'b_m_account_b,b_m_account_role_b,b_m_role_b', work]);
    assert.equal(t.status, 0, `--tables は 0(${t.stderr})`);
    const picked = JSON.parse(t.stdout);
    assert.deepEqual(picked.tables.map((x) => x.table), ['b_m_account_b', 'b_m_account_role_b', 'b_m_role_b'], '--tables は挙げた 3 つの表だけを出す');
    assert.ok(picked.tables[0].columns.includes('login_id') && picked.tables[2].columns.includes('role_name'), '--tables は列の名前を出す');
    assert.ok(t.stdout.length < 2000, `--tables の出力は小さい(${t.stdout.length} 字)`);
    assert.equal(run(['--tables', 'x', path.join(tmp, 'ない')]).status, 2, '一時フォルダに全文のファイルがないときは 2');
  }
  console.log('read-db-catalog-summary.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
