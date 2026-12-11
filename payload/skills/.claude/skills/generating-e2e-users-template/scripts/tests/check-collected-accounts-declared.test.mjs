#!/usr/bin/env node
// 目的: check-collected-accounts.mjs が、問い 9 の宣言の行(declared)の引用がそのファイルの行にあるかと、宣言したファイルがあるときに accounts の行が宣言したファイルの行で outsideDeclared の行がほかのファイルの行かと、足すと決めた ID(includeIds)が宣言の外の行か DB の利用者の行にあるかと、削除のフラグと有効期間の列の対応が表の列の一覧にあるかを確かめることを、架空のリポジトリで確かめる
// 引数: なし
// 読むもの: 1 つ上の check-collected-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCollected } from '../check-collected-accounts.mjs';

const repo = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-collected-declared-test-'));
try {
  fs.mkdirSync(path.join(repo, 'docs'));
  fs.writeFileSync(path.join(repo, 'docs', '利用者.md'), ['# 利用者', 'ログインに使う利用者は、この表に載っているものだけ', '| ログイン名 | 権限 |', '|---|---|', '| kita-clerk | clerk |', ''].join('\n'));
  fs.writeFileSync(path.join(repo, 'seed.json'), ['[', '  {"loginId": "extra-user", "role": "viewer"}', ']', ''].join('\n'));
  const declared = { path: 'docs/利用者.md', line: 2, quote: 'ログインに使う利用者は、この表に載っているものだけ' };
  const inFile = { id: 'kita-clerk', permission: 'clerk', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/利用者.md', line: 5, quote: '| kita-clerk | clerk |' }] };
  const outFile = { id: 'extra-user', permission: 'viewer', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'seed.json', line: 2, quote: '"loginId": "extra-user", "role": "viewer"' }] };
  const tables = [{ table: 'users', columns: ['login_id', 'role', 'del_flg', 'valid_to'] }];
  const ok = { accounts: [inFile], outsideDeclared: [outFile], declared, includeIds: ['extra-user'] };
  assert.deepEqual(checkCollected(ok, repo, tables), [], '宣言の行と、宣言の中と外の行と、足す ID が合う結果は通る');
  assert.ok(checkCollected({ ...ok, declared: { ...declared, quote: '載っていない字' } }, repo, tables).some((m) => m.startsWith('$.declared.quote')), '宣言の行にない引用は指摘がある');
  assert.ok(checkCollected({ ...ok, accounts: [inFile, outFile], outsideDeclared: [] }, repo, tables).some((m) => m.includes('outsideDeclared に移して')), '宣言したファイルの外の行を accounts に書くと指摘がある');
  assert.ok(checkCollected({ ...ok, outsideDeclared: [outFile, inFile] }, repo, tables).some((m) => m.includes('accounts に移して')), '宣言したファイルの行を outsideDeclared に書くと指摘がある');
  assert.ok(checkCollected({ accounts: [inFile], outsideDeclared: [outFile] }, repo, tables).some((m) => m.startsWith('$.outsideDeclared')), '宣言がないのに外の行を持つと指摘がある');
  assert.ok(checkCollected({ ...ok, includeIds: ['nobody'] }, repo, tables).some((m) => m.includes('ID nobody')), '外の行にも DB の行にもない ID を足すと指摘がある');
  fs.writeFileSync(path.join(repo, 'DB の利用者の行.json'), JSON.stringify({ rows: [{ id: 'db-only' }] }));
  assert.deepEqual(checkCollected({ ...ok, includeIds: ['db-only'] }, repo, tables, repo), [], 'DB の利用者の行にある ID は足せる');
  assert.ok(checkCollected({ ...ok, outsideDeclared: [{ ...outFile, permission: 'admin' }] }, repo, tables).some((m) => m.includes('値「admin」')), '外の行も、写した値が根拠の行にあるかを確かめる');
  const withDb = { accounts: [inFile], db: { table: 'users', columns: { id: 'login_id', permission: 'role', deletedFlag: 'del_flg', validTo: 'valid_to' }, inactiveValues: [] } };
  assert.deepEqual(checkCollected(withDb, repo, tables), [], '削除のフラグと有効期間の終わりの列の対応を受ける');
  assert.ok(checkCollected({ ...withDb, db: { ...withDb.db, columns: { ...withDb.db.columns, validFrom: 'no_such' } } }, repo, tables).some((m) => m.startsWith('$.db.columns.validFrom')), '表の列の一覧にない有効期間の列は指摘がある');
  assert.deepEqual(checkCollected({ ...withDb, db: { ...withDb.db, notChecked: ['role'].filter(() => false) } }, repo, tables), [], '扱えない列がないときは [] を受ける');
  const nc = (list) => checkCollected({ ...withDb, db: { ...withDb.db, columns: { id: 'login_id', permission: 'role' }, notChecked: list } }, repo, tables);
  assert.deepEqual(nc(['valid_to']), [], '列の一覧にある、対応に入れていない列を受ける');
  assert.ok(nc(['no_such']).some((m) => m.startsWith('$.db.notChecked')), '列の一覧にない列は指摘がある');
  assert.ok(nc(['role']).some((m) => m.includes('columns の対応に入れた列')), '対応に入れた列は指摘がある');
  console.log('check-collected-accounts-declared.test.mjs: すべて合格');
} finally {
  fs.rmSync(repo, { recursive: true, force: true });
}
