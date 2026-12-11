#!/usr/bin/env node
// 目的: 見出しの言語と書き方が違う架空の表 3 つから見出しと値の意味で決めた ID、権限、所属が、check-collected-accounts.mjs の確かめ(欄の名前の語でなく、根拠の行に値があるか)に合うことと、ログインに使うかが読めない表の「決まらない」の行で 1 になることと、権限の欄が値の欠けの書き方の行で ROLE が所属だけになり、記号だけの権限で 1 になることと、同じファイルの別の行の同じ ID(権限が viewer と、viewer と approver)が merge-accounts.mjs で 1 件にまとまり権限が 2 つになることと、区分の欄(見出し「区分」)を持つ架空の表で、同じ所属の同じ権限(viewer)の 2 人(区分「店長」「店員」)の ROLE が区分を足して違う値になり、足した欄が根拠に書かれることと、区分の値か欄の名前が根拠の行にない結果で 1 になることと、区分の欄を持たない架空の表で、ROLE が同じ利用者の数が一覧と merge-accounts.mjs の標準出力に出ることと、権限か所属を 2 組以上持つ利用者が片方の組で別の人と重なるときに区分が足されることと、権限の値がなく所属だけを持つ 2 人には区分を足さずに数に入れることと、区分の値が同じ利用者と区分の値を持たない利用者が数に入ることを確かめる。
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
  assert.ok(checkCollected({ ...undecided, undecided: [{ path: 'docs/名簿.md', line: 3, question: '問い 10' }] }, repo).some((m) => m.includes('question')), '選択肢にない問いは指摘がある');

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
  // 区分の欄を持つ架空の表: 同じ店舗の viewer の 2 人は、区分を足して ROLE が違う値になる
  put('docs/店員.md', '| ログイン名 | 区分 | 権限 | 店舗 |\n|---|---|---|---|\n| ten-a | 店長 | viewer | 北店 |\n| ten-b | 店員 | viewer | 北店 |\n| ten-c | 店員 | viewer | 南店 |\n');
  const head = ev('docs/店員.md', 1, '| ログイン名 | 区分 | 権限 | 店舗 |');
  const titled = (id, title, line, quote) => ({ ...account(id, 'viewer', title === null ? null : quote.split(' | ')[3].replace(/ \|$/, ''), [ev('docs/店員.md', line, quote), head]), title, titleField: '区分' });
  const withTitle = {
    accounts: [
      titled('ten-a', '店長', 3, '| ten-a | 店長 | viewer | 北店 |'),
      titled('ten-b', '店員', 4, '| ten-b | 店員 | viewer | 北店 |'),
      titled('ten-c', '店員', 5, '| ten-c | 店員 | viewer | 南店 |'),
    ],
    db: null,
  };
  assert.deepEqual(checkCollected(withTitle, repo), [], '区分と区分の欄の名前を根拠の行から写した結果は、確かめに合う');
  const titledList = mergeAccounts(withTitle, null, '2026-01-01 09:00').list;
  const roleById = Object.fromEntries(titledList.accounts.map((a) => [a.id, a.role]));
  assert.equal(roleById['ten-a'], '北店のviewer(店長)', '同じ所属の同じ権限の利用者は、ROLE の後ろに区分を足す');
  assert.equal(roleById['ten-b'], '北店のviewer(店員)', '区分が違う 2 人の ROLE は違う値になる');
  assert.notEqual(roleById['ten-a'], roleById['ten-b'], '店長と店員の ROLE が違う');
  assert.equal(roleById['ten-c'], '南店のviewer', 'ROLE がほかと重ならない利用者は、区分を足さない');
  assert.ok(titledList.accounts.find((a) => a.id === 'ten-a').evidence.some((e) => e.note && e.note.includes('区分') && e.note.includes('店長')), '足した区分の欄の名前と値を根拠に書く');
  assert.equal(titledList.sameRoleCount, 0, '区分を足したあとに ROLE が同じ利用者は 0 人');
  const wrongTitle = { accounts: [{ ...withTitle.accounts[0], title: '部長' }], db: null };
  assert.ok(checkCollected(wrongTitle, repo).some((m) => m.includes('.title')), '根拠の行にない区分の値は指摘がある');
  const wrongField = { accounts: [{ ...withTitle.accounts[0], titleField: '役職' }], db: null };
  assert.ok(checkCollected(wrongField, repo).some((m) => m.includes('.titleField')), '根拠の行にない区分の欄の名前は指摘がある');
  const halfTitle = { accounts: [{ ...withTitle.accounts[0], titleField: null }], db: null };
  assert.ok(checkCollected(halfTitle, repo).some((m) => m.includes('片方だけ')), '区分と区分の欄の名前の片方だけを持つ結果は指摘がある');

  // 区分の欄を持たない架空の表: 同じ店舗の viewer の 2 人は ROLE が同じで、その数が一覧と標準出力に出る
  put('docs/区分なし.md', '| ログイン名 | 権限 | 店舗 |\n|---|---|---|\n| mise-a | viewer | 北店 |\n| mise-b | viewer | 北店 |\n');
  const noTitle = {
    accounts: [
      account('mise-a', 'viewer', '北店', [ev('docs/区分なし.md', 3, '| mise-a | viewer | 北店 |')]),
      account('mise-b', 'viewer', '北店', [ev('docs/区分なし.md', 4, '| mise-b | viewer | 北店 |')]),
    ],
    db: null,
  };
  assert.deepEqual(checkCollected(noTitle, repo), [], '区分の欄を持たない結果は、確かめに合う');
  const noTitleDir = path.join(tmp, 'no-title');
  fs.mkdirSync(noTitleDir);
  fs.writeFileSync(path.join(noTitleDir, '集めたアカウントの結果.json'), JSON.stringify(noTitle));
  const mg = spawnSync(process.execPath, [path.join(here, '..', 'merge-accounts.mjs'), noTitleDir, '--at', '2026-01-01 09:00'], { encoding: 'utf8' });
  assert.equal(mg.status, 0, 'まとめは 0 で終わる');
  const noTitleList = JSON.parse(fs.readFileSync(path.join(noTitleDir, '集めたアカウントの一覧.json'), 'utf8'));
  assert.deepEqual(noTitleList.accounts.map((a) => a.role), ['北店のviewer', '北店のviewer'], '区分の欄がないときは ROLE を変えない');
  assert.equal(noTitleList.sameRoleCount, 2, 'ROLE が同じ利用者の数を一覧に入れる');
  assert.equal(JSON.parse(mg.stdout).sameRoleCount, 2, 'ROLE が同じ利用者の数を、標準出力の一覧に出す');
  // 権限か所属を 2 組以上持つ利用者が、片方の組で別の人と重なるときも、組ごとに比べて区分を足す
  const multi = mergeAccounts({
    accounts: [
      { ...account('kake-a', ['viewer', 'editor'], ['北店', '南店'], []), title: '店長', titleField: '区分' },
      { ...account('kake-b', 'viewer', '北店', []), title: '店員', titleField: '区分' },
      { ...account('kake-c', 'editor', '東店', []), title: '店員', titleField: '区分' },
    ],
    db: null,
  }, null, '2026-01-01 09:00').list;
  const multiRole = Object.fromEntries(multi.accounts.map((a) => [a.id, a.role]));
  assert.equal(multiRole['kake-a'], '北店のviewer、南店のeditor(店長)', '2 組を持つ利用者は、北店の viewer の組が重なるので区分を足す');
  assert.equal(multiRole['kake-b'], '北店のviewer(店員)', '重なる相手の利用者にも区分を足す');
  assert.equal(multiRole['kake-c'], '東店のeditor', 'どの組も重ならない利用者は、区分を足さない');
  assert.equal(multi.sameRoleCount, 0, '区分を足したあとに ROLE が同じ利用者は 0 人');

  // 権限の値がなく所属だけを持つ 2 人は、(所属, 権限) の組を持たないので区分を足さず、ROLE が同じ利用者の数に入る
  const noPerm = mergeAccounts({
    accounts: [
      { ...account('nashi-a', null, '北店', []), title: '店長', titleField: '区分' },
      { ...account('nashi-b', null, '北店', []), title: '店員', titleField: '区分' },
    ],
    db: null,
  }, null, '2026-01-01 09:00').list;
  assert.deepEqual(noPerm.accounts.map((a) => a.role), ['北店', '北店'], '権限の値がない利用者には区分を足さない');
  assert.equal(noPerm.sameRoleCount, 2, '権限の値がなく ROLE が同じ 2 人を、ROLE が同じ利用者の数に入れる');

  // 区分の値が同じ 2 人と、区分の値を持たない 2 人は、区分を足しても ROLE が同じなので、数に入る
  const sameTitle = mergeAccounts({
    accounts: [
      { ...account('onaji-a', 'viewer', '北店', []), title: '店員', titleField: '区分' },
      { ...account('onaji-b', 'viewer', '北店', []), title: '店員', titleField: '区分' },
      { ...account('onaji-c', 'editor', '北店', []), title: null, titleField: null },
      { ...account('onaji-d', 'editor', '北店', []), title: null, titleField: null },
    ],
    db: null,
  }, null, '2026-01-01 09:00').list;
  assert.deepEqual(sameTitle.accounts.map((a) => a.role), ['北店のviewer(店員)', '北店のviewer(店員)', '北店のeditor', '北店のeditor'], '区分が同じ 2 人は同じ区分を足し、区分を持たない 2 人は ROLE を変えない');
  assert.equal(sameTitle.sameRoleCount, 4, '区分の値が同じ利用者と、区分の値を持たない利用者を、ROLE が同じ利用者の数に入れる');
  console.log('check-collected-accounts-headers.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
