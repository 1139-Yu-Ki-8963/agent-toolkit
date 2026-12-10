#!/usr/bin/env node
// 目的: 見出しの言語と書き方が違う架空の表 3 つから見出しと値の意味で決めた ID、権限、所属が、check-collected-accounts.mjs の確かめ(欄の名前の語でなく、根拠の行に値があるか)に合うことと、ログインに使うかが読めない表の「決まらない」の行で 1 になることと、権限の欄が値の欠けの書き方の行で ROLE が所属だけになり、記号だけの権限で 1 になることと、同じファイルの別の行の同じ ID(権限が viewer と、viewer と approver)が merge-accounts.mjs で 1 件にまとまり権限が 2 つになることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の check-collected-accounts.mjs と merge-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のアプリのリポジトリ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCollected } from '../check-collected-accounts.mjs';
import { mergeAccounts } from '../merge-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-collected-accounts.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-collected-headers-test-'));
const repo = path.join(tmp, 'app');
const put = (rel, text) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const account = (id, permission, belong, ev) => ({ id, permission, belong, assignments: [], status: null, active: '有効', evidence: ev });
const ev = (p, line, quote) => ({ path: p, line, quote });
try {
  // 見出しの言語と書き方が違う架空の表 3 つ
  put('docs/利用者.md', '| ログイン名 | 権限 | 店舗 |\n|---|---|---|\n| hanako-k | 承認者 | 東店 |\n');
  put('docs/users-en.md', '| Sign-in ID | Access level | Team |\n|---|---|---|\n| tom.b | editor | Sales |\n');
  put('db/seed.sql', "INSERT INTO acct_tbl (acct, lvl, org) VALUES ('kenji01', 'viewer', 'west');\n");
  const three = {
    accounts: [
      account('hanako-k', '承認者', '東店', [ev('docs/利用者.md', 3, '| hanako-k | 承認者 | 東店 |')]),
      account('tom.b', 'editor', 'Sales', [ev('docs/users-en.md', 3, '| tom.b | editor | Sales |')]),
      account('kenji01', 'viewer', 'west', [ev('db/seed.sql', 1, "('kenji01', 'viewer', 'west')")]),
    ],
    db: null,
  };
  assert.deepEqual(checkCollected(three, repo), [], '見出しが「ログイン名」「Sign-in ID」、列が acct と lvl の表から決めた結果は、確かめに合う');
  const { list } = mergeAccounts(three, null, '2026-01-01 09:00');
  assert.deepEqual(list.accounts.map((a) => [a.id, a.role]), [['hanako-k', '東店の承認者'], ['kenji01', 'westのviewer'], ['tom.b', 'Salesのeditor']], '3 つの表の ID、権限、所属から ROLE を作る');

  // 見出しが「名前」だけで、ログインに使うかが読めない表は「決まらない」の行にし、確かめが 1 で止める
  put('docs/名簿.md', '| 名前 |\n|---|\n| 山田 |\n');
  const undecided = { accounts: three.accounts, db: null, undecided: [{ path: 'docs/名簿.md', line: 3, question: '問い 2' }] };
  const f = path.join(tmp, 'undecided.json');
  fs.writeFileSync(f, JSON.stringify(undecided));
  const r = spawnSync(process.execPath, [script, f, repo], { encoding: 'utf8' });
  assert.equal(r.status, 1, '「決まらない」の行があるときは 1');
  assert.ok(r.stderr.includes('docs/名簿.md:3') && r.stderr.includes('問い 2'), '標準エラーに、ファイルと行の番号と問いを出す');
  assert.ok(checkCollected({ ...undecided, undecided: [{ path: 'docs/名簿.md', line: 3, question: '問い 9' }] }, repo).some((m) => m.includes('question')), '選択肢にない問いは指摘がある');

  // 権限の欄が、その表で値の欠けとして使う書き方(-)の行は、権限を null にし、ROLE が所属だけになる
  put('docs/欠け.md', '| ログイン名 | 権限 | 店舗 |\n|---|---|---|\n| jiro-s | - | 北店 |\n| aki-t | clerk | - |\n');
  const missing = { accounts: [account('jiro-s', null, '北店', [ev('docs/欠け.md', 3, '| jiro-s | - | 北店 |')])], db: null };
  assert.deepEqual(checkCollected(missing, repo), [], '権限が null で所属を持つ結果は、確かめに合う');
  assert.equal(mergeAccounts(missing, null, '2026-01-01 09:00').list.accounts[0].role, '北店', 'ROLE が所属だけになる');
  const dash = { accounts: [account('jiro-s', '-', '北店', [ev('docs/欠け.md', 3, '| jiro-s | - | 北店 |')])], db: null };
  assert.ok(checkCollected(dash, repo).some((m) => m.includes('記号だけ')), '権限に値の欠けの記号を入れた結果は指摘がある');
  const dashBelong = { accounts: [account('aki-t', 'clerk', '-', [ev('docs/欠け.md', 4, '| aki-t | clerk | - |')])], db: null };
  assert.ok(checkCollected(dashBelong, repo).some((m) => m.includes('記号だけ')), '所属に値の欠けの記号を入れた結果は指摘がある');
  const none = { accounts: [account('jiro-s', null, null, [ev('docs/欠け.md', 3, '| jiro-s | - | 北店 |')])], db: null };
  assert.ok(checkCollected(none, repo).some((m) => m.includes('権限も所属も持たない')), '権限も所属もない結果は指摘がある');

  // 同じ ID が同じファイルの 2 行にあり、権限が違うときは、行ごとに 1 件ずつ書き、まとめると権限が 2 つになる
  put('docs/重なり.md', '| ログイン名 | 権限 |\n|---|---|\n| sato-m | viewer |\n| sato-m | viewer/approver |\n| ito-y | editor/viewer |\n');
  const dup = {
    accounts: [
      account('sato-m', 'viewer', null, [ev('docs/重なり.md', 3, '| sato-m | viewer |')]),
      account('sato-m', ['viewer', 'approver'], null, [ev('docs/重なり.md', 4, '| sato-m | viewer/approver |')]),
    ],
    db: null,
  };
  assert.deepEqual(checkCollected(dup, repo), [], '同じファイルの別の行の同じ ID は、行ごとに書いてよい');
  const merged = mergeAccounts(dup, null, '2026-01-01 09:00').list.accounts;
  assert.equal(merged.length, 1, '同じ ID は 1 件にまとまる');
  assert.equal(merged[0].role, 'viewer、approver', '権限が viewer と approver の 2 つになる');
  const sameLine = { accounts: [dup.accounts[0], { ...dup.accounts[0] }], db: null };
  assert.ok(checkCollected(sameLine, repo).some((m) => m.includes('重ねて書いている')), '同じ行から同じ ID を 2 件書いた結果は指摘がある');
  console.log('check-collected-accounts-headers.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
