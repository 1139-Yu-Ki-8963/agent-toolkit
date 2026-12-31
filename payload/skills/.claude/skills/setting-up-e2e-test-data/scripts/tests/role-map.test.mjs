#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-users-env.sql が、テストケースの呼び名を、対応のファイル info/利用者の呼び名.json で利用者の役割に引くことを、5 つの形と、ファイルが無いときで確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/check-users-env.sql、fixtures-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { jsonFor } from './fixtures-json.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'role-map-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
const env3 = ([key, role]) => `E2E_USER_${key}_ID=id-${key.toLowerCase()}\nE2E_USER_${key}_ROLE=${role}\nE2E_USER_${key}_PASSWORD=pw-${key}-zZ9x7\n`;
// 架空の図書館。利用者は司書と館長だけで、呼び名は設計書の言い方のまま。
w('secrets/users.env', [['LIBRARIAN', '司書'], ['DIRECTOR', '館長']].map(env3).join(''));
const names = ['司書', '図書係', '管理者', '司書か会員', '来館者'];
const md = `| ID | 前提条件 |\n|---|---|\n${names.map((n, i) => `| TC-0${i + 1} | だれ: ${n}。画面: 一覧(/books)。データ: なし。 |`).join('\n')}\n`;
w('元.json', jsonFor('元/元.json', `# 結合のテストケース\n\n${md}`));
const inspect = () => {
  const r = spawnSync(process.execPath, [script, '決まり/まとめ.sql/check-users-env.sql', '見る:=すべて', `e2e:=${tmp}`, `元:=${path.join(tmp, '元.json')}`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test('対応のファイルが無いときは、字が同じ役割と「A か B」だけを引く(今までの動き)', () => {
  const r = inspect();
  assert.deepEqual(r.roleUsers['司書'], ['LIBRARIAN']);
  assert.deepEqual(r.missingByName['図書係'], ['図書係']);
  assert.deepEqual(r.missingByName['司書か会員'], ['会員']);
  // 利用者のいない役割の集まりを、順の違いを除いて比べるために並べ替える
  assert.deepEqual([...r.missingRoles].sort(), ['会員', '図書係', '来館者', '管理者'].sort());
});

test('対応のファイルがあるときは、字が同じ役割、対応の役割、配列の役割、「A か B」を引き、対応にもない呼び名は保留の行を出す', () => {
  w('info/利用者の呼び名.json', JSON.stringify({ 持ち主: 'プロジェクトが持つ。スキルは上書きしない', 対応: [{ 呼び名: '図書係', 役割: '司書' }, { 呼び名: '管理者', 役割: ['館長', '司書'] }, { 呼び名: '会員', 役割: '登録者' }] }));
  const r = inspect();
  assert.deepEqual(r.roleUsers['司書'], ['LIBRARIAN']);
  assert.deepEqual(r.roleUsers['図書係'], ['LIBRARIAN']);
  // 管理者に当たる利用者 2 人を、順の違いを除いて比べるために並べ替える
  assert.deepEqual([...r.roleUsers['管理者']].sort(), ['DIRECTOR', 'LIBRARIAN']);
  assert.equal(r.missingByName['図書係'], undefined);
  assert.equal(r.missingByName['管理者'], undefined);
  // 「A か B」の B(会員)は、対応の先の登録者にも利用者がいないので、会員が足りない役割になる
  assert.deepEqual(r.missingByName['司書か会員'], ['会員']);
  assert.deepEqual(r.unmappedNames, ['来館者']);
  // 対応のない呼び名と、追加する行の案が出ることを確かめるため
  assert.match(r.roleMapLines[0], /呼び名の対応が無い: 来館者。追加する行: \{ "呼び名": "来館者"/);
  assert.deepEqual(r.problems, []);
});

test('対応のファイルの形の外れは、problems に出す', () => {
  w('info/利用者の呼び名.json', JSON.stringify({ 対応: [{ 呼び名: '', 役割: 'x' }] }));
  assert.equal(inspect().problems.length, 1);
});
