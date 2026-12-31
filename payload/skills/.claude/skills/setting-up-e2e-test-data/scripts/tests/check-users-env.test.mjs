#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-users-env.sql が、secrets の 2 つのファイルの形の問題と、呼び名に当たる利用者を JSON で出し、見張りの値(Fake- で始まる ID とパスワード)を出力に出さないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/check-users-env.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 見張りの値(Fake- で始まる ID とパスワード)が、出力に出ないことも確かめる。
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import { casesFromTable } from './fixtures-json.mjs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'users-env-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const inspectSecrets = (dir, cases) => judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/まとめ.sql/check-users-env.sql'), inputs: { 見る: { 値: 'すべて' }, e2e: { 値: dir }, ...(cases ? { 元: { 値: cases } } : {}) } }).出す物.利用者の結果;
// 値を持つ表 秘_人 は、決まりの出す物に出ない。読み取りの中身は、確かめのための SQL で見る
const peek = path.join(tmp, '見る.sql');
fs.writeFileSync(peek, `-- 先に: ${path.join(path.dirname(script), '..', '決まり/まとめ.sql/秘密.sql')}\nCREATE TABLE 要る入力(名前 TEXT); CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 1, 1, 1, 1 WHERE 0; CREATE VIEW 出す物(名前, 中身) AS SELECT 'users', json_group_array(json_object('file', file, 'key', 名, 'name', name, 'role', role, 'password', password) ORDER BY i) FROM 秘_人;`);
const readSecrets = (dir) => judgeSync({ rules: peek, inputs: { e2e: { 値: dir } } }).出す物;
let n = 0;
// e2e のフォルダを作り、secrets の 2 つのファイル(null のときは置かない)を書いて、パスを返す。
const e2e = (users, generated = null) => {
  const dir = path.join(tmp, `app-${n++}`, 'e2e');
  fs.mkdirSync(path.join(dir, 'secrets'), { recursive: true });
  if (users !== null) fs.writeFileSync(path.join(dir, 'secrets', 'users.env'), users);
  if (generated !== null) fs.writeFileSync(path.join(dir, 'secrets', 'generated.env'), generated);
  return dir;
};
const three = (key, role, id = `Fake-${key}-id`, pw = `Fake-${key}-pw01`) => `E2E_USER_${key}_ID=${id}\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=${pw}\n`;
// 2 つ目からの引数は、「元:=<テストケースの JSON>」か「見る:=追加」の形で渡す(見る:= は、後に渡した値を使う)
const run = (dir, ...a) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/check-users-env.sql', '見る:=すべて', ...(dir === undefined ? [] : [`e2e:=${dir}`]), ...a], { encoding: 'utf8' });
// 見本の ID とパスワードの値が持つ字 Fake- が、出力に出ないことを確かめるため
const quiet = (r) => assert.ok(!/Fake-/.test(r.stdout + r.stderr), `ID かパスワードの値が出力に出た:\n${r.stdout}`);
const md = (rows) => { const p = path.join(tmp, `cases-${n++}.json`); const table = `# 結合のテストケース\n\n| ID | 前提条件 |\n|---|---|\n${rows.map(([id, who]) => `| ${id} | だれ: ${who}。画面: 一覧(/list)。データ: なし。 |`).join('\n')}\n`; fs.writeFileSync(p, JSON.stringify(casesFromTable(table))); return p; };

test('3 行のそろった 2 つのファイルは、問題なしで、<名前> を名前の順に出す', () => {
  const dir = e2e(three('STORE_SOUTH', '南店の店員') + three('ADMIN', '管理者'), three('E2E_CLERK', '店員', 'e2e-clerk'));
  const r = run(dir);
  quiet(r);
  assert.equal(r.status, 0);
  const j = JSON.parse(r.stdout);
  assert.deepEqual([j.usersFile, j.generatedFile, j.users, j.generated, j.problems], ['ある', 'ある', ['ADMIN', 'STORE_SOUTH'], ['E2E_CLERK'], []]);
});

test('ファイルがないときは「ない」で、利用者を 0 人とする', () => {
  const j = JSON.parse(run(e2e(null)).stdout);
  assert.deepEqual([j.usersFile, j.generatedFile, j.users, j.generated, j.problems], ['ない', 'ない', [], [], []]);
});

test('形の問題を、<名前> と行の種類と数だけで出す', () => {
  const dir = e2e(
    'E2E_USER_ADMIN_ID=Fake-a\nE2E_USER_ADMIN_PASSWORD=Fake-12345\n' + three('SHORT', '店長', 'Fake-s', 'Fk1') + 'E2E_USER_ONLY_ROLE=店員\nDB_URL=Fake-url\n' + three('BOTH', '受付'),
    three('CLERK', '店員', 'Fake-clerk') + three('BOTH', '受付', 'e2e-both'),
  );
  const r = run(dir);
  quiet(r);
  const p = JSON.parse(r.stdout).problems;
  for (const want of ['users.env: E2E_USER_<名前>_ID、_ROLE、_PASSWORD の形でない変数が 1 個', 'users.env の SHORT: パスワードが 6 字より短い', 'generated.env の CLERK: 名前が E2E_ で始まらない', 'generated.env の CLERK: ID が e2e- で始まらない', 'BOTH: users.env と generated.env の両方にある']) assert.ok(p.includes(want), `${want}\n${p.join('\n')}`);
});

test('3 行がそろわない既存の利用者は除き、除いた利用者ごとに足りない行を出す(値は出さない)', () => {
  const dir = e2e('E2E_USER_ADMIN_ID=Fake-a\nE2E_USER_ADMIN_PASSWORD=Fake-12345\n' + three('OK', '店員') + 'E2E_USER_ONLY_ROLE=店員\nE2E_USER_EMPTY_ID=Fake-e\nE2E_USER_EMPTY_ROLE=店員\nE2E_USER_EMPTY_PASSWORD=\n');
  const r = run(dir);
  quiet(r);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.users, ['OK']);
  assert.deepEqual(j.excluded, ['除いた利用者: ADMIN。足りない行: E2E_USER_ADMIN_ROLE', '除いた利用者: EMPTY。足りない行: E2E_USER_EMPTY_PASSWORD', '除いた利用者: ONLY。足りない行: E2E_USER_ONLY_ID、E2E_USER_ONLY_PASSWORD']);
  assert.deepEqual(j.problems.filter((x) => /ADMIN|EMPTY|ONLY/.test(x)), []);
  assert.ok(r.stderr.includes('除いた利用者: ADMIN。足りない行: E2E_USER_ADMIN_ROLE'), r.stderr);
  // 除いた利用者の呼び名は、利用者のいない役割になる
  assert.deepEqual(inspectSecrets(dir, md([['TC-1', '店員']])).roleUsers, { 店員: ['OK'] });
});

test('テストケースの JSON を渡すと、呼び名ごとに利用者を引き、利用者のいない役割と仮-番号の呼び名を出す', () => {
  const dir = e2e(three('ADMIN', '管理者') + three('STORE_NORTH', '北店の店員'), three('E2E_CLERK', '店員', 'e2e-clerk'));
  const m = md([['TC-1', '管理者'], ['TC-2', '北店の店員、店員か店長'], ['TC-3', '南店の店員'], ['TC-4', '仮-1 の利用者'], ['TC-5', 'ログインしていない'], ['TC-6', '店員(北店、南店)']]);
  const r = run(dir, `元:=${m}`);
  quiet(r);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.roleUsers, { 管理者: ['ADMIN'], 北店の店員: ['STORE_NORTH'], 店員か店長: ['E2E_CLERK'], 南店の店員: [], '店員(北店、南店)': [] });
  assert.deepEqual(j.missingRoles, ['店長', '南店の店員', '店員(北店、南店)']);
  assert.deepEqual(j.missingByName, { 店員か店長: ['店長'], 南店の店員: ['南店の店員'], '店員(北店、南店)': ['店員(北店、南店)'] });
  assert.deepEqual(j.undecidedRoles, ['仮-1 の利用者']);
});

test('呼び名のままの _ROLE の利用者がいる「A か B」は、役割に分けない', () => {
  const dir = e2e(three('EITHER', '店員か店長'));
  const j = inspectSecrets(dir, md([['TC-1', '店員か店長']]));
  assert.deepEqual([j.roleUsers, j.missingRoles], [{ 店員か店長: ['EITHER'] }, []]);
});

test('読み込みの決まり: 決まり/まとめ.sql/秘密.sql は値を返し、利用者の名前は英小文字と - で、呼び名は括弧の外の「、」で分ける', () => {
  const { users } = readSecrets(e2e(three('STORE_NORTH', '北店の店員')));
  assert.deepEqual(users.map((u) => [u.file, u.key, u.name, u.role]), [['users.env', 'STORE_NORTH', 'store-north', '北店の店員']]);
  assert.equal(users[0].password, 'Fake-STORE_NORTH-pw01');
  assert.deepEqual(Object.keys(inspectSecrets(e2e(null), md([['TC-1', '管理者、店員(北店、南店)、ログインしていない']])).roleUsers), ['管理者', '店員(北店、南店)']);
  assert.equal(readSecrets(e2e(null, three('E2E_STORE_NORTH', '北店の店員'))).users[0].name, 'e2e-store-north');
});

test('見る:=追加 は、generated.env の利用者と、generated.env の行の問題だけを出し、値を出さない', () => {
  const dir = e2e(three('ADMIN', '管理者') + 'OTHER=1\n', three('E2E_CLERK', '店員', 'e2e-clerk') + three('CLERK2', '店員', 'x-id'));
  const r = run(dir, '見る:=追加');
  quiet(r);
  assert.equal(r.status, 0);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(j), ['generatedFile', 'generated', 'problems']);
  assert.deepEqual([j.generatedFile, j.generated], ['ある', ['CLERK2', 'E2E_CLERK']]);
  // users.env の行の問題を出さず、generated.env の行の問題だけを出すことを確かめるため
  assert.ok(j.problems.length > 0 && j.problems.every((p) => p.includes('generated.env')), j.problems.join('\n'));
});

test('呼び出しの誤りは終了コード 2', () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'ない')).status, 2);
  assert.equal(run(e2e(null), `元:=${path.join(tmp, 'ない.json')}`).status, 2);
  assert.equal(run(e2e(null), `元:=${md([])}`, 'x').status, 2);
});

test('呼び出しの誤りは、標準エラーに、何が起きたかと直し方を出し、標準出力に出さない', () => {
  for (const r of [run(), run(path.join(tmp, 'ない')), run(e2e(null), `元:=${path.join(tmp, 'ない.json')}`)]) {
    assert.equal(r.stdout, '');
    // 標準エラーに、呼び出しの誤りと直し方が出ることを確かめるため
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: /m);
  }
});

test('roles は users.env の _ROLE の値を、重ねずに、利用者の名前の順に出す(generated.env の役割は入れない)', () => {
  const dir = e2e(three('STORE_SOUTH', '店員') + three('ADMIN', '管理者') + three('CLERK', '店員'), three('E2E_BUYER', '客', 'e2e-buyer'));
  const r = run(dir);
  quiet(r);
  assert.deepEqual(JSON.parse(r.stdout).roles, ['管理者', '店員']);
  assert.deepEqual(JSON.parse(run(e2e(null)).stdout).roles, []);
});

