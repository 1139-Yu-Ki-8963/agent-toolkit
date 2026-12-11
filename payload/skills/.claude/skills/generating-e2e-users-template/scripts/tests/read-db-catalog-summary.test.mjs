#!/usr/bin/env node
// 目的: read-db-catalog.mjs の candidateTables と summaryOf が、表の名前か列の名前がログインする人を表す表だけを利用者の表の候補に選び、表の件数と候補とその列の名前と全文のファイルのパスだけの要約を作ることと、候補が上限を超えるときは、候補の表と列の名前を 40 KB 以下で 1000 行以下のファイルに分けて書き、そのパスを要約に出すことと、ツールのフォルダに better-sqlite3 があるときは、表の多い SQLite の見本の DB で、標準出力が要約だけで、全文が一時フォルダの「DB の表と列の一覧.json」にあることを、架空の値で確かめる。
// 引数: なし
// 読むもの: 1 つ上の read-db-catalog.mjs、ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)の better-sqlite3(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { candidateTables, summaryOf, CANDIDATE_LIMIT, CANDIDATE_PREFIX, CANDIDATE_BYTES, CANDIDATE_LINES } from '../read-db-catalog.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-catalog-summary-test-'));
try {
  const tables = [
    { table: 'orders', columns: ['id', 'item'] },
    { table: 'app_members', columns: ['access', 'login_name'] },
    { table: 'auth.users', columns: ['id', 'status'] },
    { table: 'people_log', columns: ['note'] },
    { table: 'shops', columns: ['id', 'email'] },
    { table: 'invoices', columns: ['id', 'account_id', 'customer_email'] },
    { table: 'authors', columns: ['id', 'name'] },
  ];
  assert.deepEqual(candidateTables(tables).map((t) => t.table), ['app_members', 'auth.users', 'people_log', 'shops'], '表の名前の語か列の名前がログインする人を表す表を候補にし、account_id と customer_email の列と authors の表は候補にしない');
  const many = Array.from({ length: CANDIDATE_LIMIT + 1 }, (_, i) => ({ table: `user_${i}`, columns: ['login_id'] }));
  const sm = summaryOf(many, '/tmp/x.json');
  assert.ok(sm.columnsOmitted === true && sm.candidates.every((t) => !t.columns), '候補が上限を超えるときは、表の名前だけを出す');
  // 候補が上限を超えるときも、候補の表と列の名前を、全文のファイルより小さい分けたファイルで読める
  const wide = Array.from({ length: 400 }, (_, i) => ({ table: `b_m_account_${i}_b`, columns: Array.from({ length: 30 }, (__, k) => `column_name_${k}`) }));
  const cdir = path.join(tmp, 'cand');
  fs.mkdirSync(cdir);
  fs.writeFileSync(path.join(cdir, `${CANDIDATE_PREFIX}099.json`), '[]\n');
  const sw = summaryOf(wide, '/tmp/x.json', cdir);
  assert.ok(sw.columnsOmitted && sw.candidateFiles.length >= 2, `候補の表と列の名前を 2 つ以上のファイルに分ける(${sw.candidateFiles.length} 個)`);
  const back = sw.candidateFiles.flatMap((f) => {
    assert.ok(fs.statSync(f).size <= CANDIDATE_BYTES, '分けたファイルは 40 KB 以下');
    assert.ok(fs.readFileSync(f, 'utf8').split('\n').length <= CANDIDATE_LINES, '分けたファイルは 1000 行以下');
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  });
  assert.deepEqual(back, wide, '分けたファイルを合わせると、候補の表と列の名前のすべてになる');
  assert.ok(!fs.existsSync(path.join(cdir, `${CANDIDATE_PREFIX}099.json`)), '前の回の分けたファイルを消す');
  const s = summaryOf(tables, '/tmp/x/DB の表と列の一覧.json');
  assert.equal(s.tableCount, 7, '要約は表の件数を持つ');
  assert.deepEqual(s.candidates[0], { table: 'app_members', columns: ['access', 'login_name'] }, '要約の候補は列の名前を持つ');
  assert.deepEqual(Object.keys(s), ['tableCount', 'candidates', 'fullList'], '要約は 3 つの欄だけを持つ');

  let Database = null;
  try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
  if (!Database) {
    console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、表の多い SQLite の見本の DB で流すケースを飛ばした');
  } else {
    const file = path.join(tmp, 'many.sqlite');
    const d = new Database(file);
    // 表の多い SaaS の DB のように、どの表もほかの表を指す account_id を持つ
    for (let i = 0; i < 300; i += 1) d.exec(`CREATE TABLE log_${i} (id INTEGER, account_id INTEGER, ${Array.from({ length: 20 }, (_, k) => `c${k} TEXT`).join(', ')});`);
    d.exec('CREATE TABLE staff (login_id TEXT, role TEXT, pw_hash TEXT);');
    d.close();
    const r = spawnSync(process.execPath, [path.join(here, '..', 'read-db-catalog.mjs'), 'SQLite', 'E2E_TEST_READ_DB_URL', tools, tmp], { encoding: 'utf8', env: { ...process.env, E2E_TEST_READ_DB_URL: file } });
    assert.equal(r.status, 0, `カタログを読むと 0(${r.stderr})`);
    const out = JSON.parse(r.stdout);
    assert.equal(out.tableCount, 301, '標準出力の要約は表の件数を持つ');
    assert.deepEqual(out.candidates, [{ table: 'staff', columns: ['login_id', 'role'] }], '標準出力の候補は利用者の表だけで、秘密の値の列を除く');
    assert.ok(r.stdout.length < 2000, `標準出力は小さい(${r.stdout.length} 字)`);
    assert.equal(JSON.parse(fs.readFileSync(out.fullList, 'utf8')).tables.length, 301, '全文は一時フォルダのファイルにある');
  }
  console.log('read-db-catalog-summary.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
