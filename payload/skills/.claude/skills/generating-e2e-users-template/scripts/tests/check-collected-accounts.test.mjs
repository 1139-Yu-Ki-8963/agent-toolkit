#!/usr/bin/env node
// 目的: check-collected-accounts.mjs が、見本の結果で 0 になり、「決まらない」、根拠の引用が行にない、パスワードの欄、パスワードの列、ID の空、選択肢にない値、表と列の一覧にない名前、件数(db がなく 0 件)、写した値が根拠の行にないこと、exclude の選択肢にない値、結果の間の食い違い(同じファイルの同じ ID の重なり、status と active の食い違い、列の重なり、問い 6 にない無効の値)で 1 になり、引数の誤りで 2 になることを確かめる。
// 引数: なし
// 読むもの: このテストと同じフォルダの 見本/(架空のアプリのファイルと集めたアカウントの結果.json)、1 つ上の check-collected-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCollected } from '../check-collected-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-collected-accounts.mjs');
const sample = path.join(here, '見本');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-collected-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const base = () => JSON.parse(fs.readFileSync(path.join(sample, '集めたアカウントの結果.json'), 'utf8'));
try {
  assert.equal(run(path.join(sample, '集めたアカウントの結果.json'), sample).status, 0, '見本の結果は 0');
  const cases = [
    ['active が「決まらない」', (r) => { r.accounts[0].active = '決まらない'; }],
    ['active が選択肢にない', (r) => { r.accounts[0].active = 'たぶん有効'; }],
    ['引用が行にない', (r) => { r.accounts[0].evidence[0].quote = "('nobody', 'clerk'"; }],
    ['行の番号がファイルの外', (r) => { r.accounts[0].evidence[0].line = 99; }],
    ['パスワードの欄を持つ', (r) => { r.accounts[0].password = 'x'; }],
    ['ID が空', (r) => { r.accounts[0].id = ''; }],
    ['根拠が secrets の下', (r) => { r.accounts[0].evidence[0].path = 'secrets/users.env'; }],
    ['パスワードの列を選ぶ', (r) => { r.db = { table: 'users', columns: { id: 'login_id', permission: 'password_hash' }, inactiveValues: [] }; }],
    ['表の名前の形が違う', (r) => { r.db = { table: 'users; DROP', columns: { id: 'login_id', permission: 'role' }, inactiveValues: [] }; }],
    ['表の一覧にない表', (r) => { r.db = { table: 'members', columns: { id: 'login_id', permission: 'role' }, inactiveValues: [] }; }],
    ['表の列の一覧にない列', (r) => { r.db = { table: 'users', columns: { id: 'email', permission: 'role' }, inactiveValues: [] }; }],
    ['2 つの欄に同じ列', (r) => { r.db = { table: 'users', columns: { id: 'login_id', permission: 'login_id' }, inactiveValues: [] }; }],
    ['問い 6 にない無効の値', (r) => { r.db = { table: 'users', columns: { id: 'login_id', permission: 'role' }, inactiveValues: ['pending'] }; }],
    ['同じファイルの同じ ID を 2 件', (r) => { r.accounts.push({ ...r.accounts[0] }); }],
    ['status が deleted なのに有効', (r) => { r.accounts[4].active = '有効'; }],
    ['status が active なのに無効', (r) => { r.accounts[0].active = '無効'; }],
    ['db がなく 0 件', (r) => { r.accounts = []; }],
    ['ID が根拠の行にない', (r) => { r.accounts[1].id = 'kita-boss'; }],
    ['所属が根拠の行にない', (r) => { r.accounts[3].belong = '東店'; }],
    ['所属を引いた行が根拠にない', (r) => { r.accounts[0].evidence = r.accounts[0].evidence.slice(0, 1); }],
    ['exclude が選択肢にない', (r) => { r.accounts[0].exclude = 'たぶん'; }],
  ];
  for (const [name, change] of cases) {
    const r = base();
    change(r);
    assert.ok(checkCollected(r, sample).length > 0, `${name}は指摘がある`);
  }
  const bad = base();
  bad.accounts[0].active = '決まらない';
  const f = path.join(tmp, 'bad.json');
  fs.writeFileSync(f, JSON.stringify(bad));
  const r = run(f, sample);
  assert.equal(r.status, 1, '「決まらない」の結果は 1');
  assert.ok(r.stderr.includes('決まらない'), '直す箇所を標準エラーに出す');
  const ok = base();
  ok.db = { table: 'users', columns: { id: 'login_id', permission: 'role', belong: 'store', assignments: null, status: 'status' }, inactiveValues: ['deleted', 'locked'] };
  assert.deepEqual(checkCollected(ok, sample), [], '形の合う db の欄は指摘がない');
  assert.deepEqual(checkCollected({ accounts: [], db: ok.db }, sample), [], 'db があれば 0 件でも指摘がない');
  const ex = base();
  ex.accounts[0].active = '無効';
  ex.accounts[0].exclude = 'はい';
  assert.deepEqual(checkCollected(ex, sample), [], 'ユーザーが除いた件は、status と active の食い違いを確かめない');
  const okRun = run(path.join(sample, '集めたアカウントの結果.json'), sample);
  assert.ok(okRun.stdout.includes('7 件(有効 6 件、無効 1 件)'), '件数を標準出力に出す');
  fs.writeFileSync(path.join(tmp, 'broken.json'), '{');
  assert.equal(run(path.join(tmp, 'broken.json'), sample).status, 2, 'JSON でないときは 2');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('check-collected-accounts.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
