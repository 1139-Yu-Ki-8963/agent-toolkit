#!/usr/bin/env node
// 目的: build-outputs.mjs が 3 つのファイルを作り、雛形の 3 行の形を確かめることと、既存のアカウント.html が、step 4-1 の表示と同じ条件で、ファイルにだけある権限、DB に権限がないこと、宣言したファイル(伏せた字を持つ引用は出さない)、アカウントの行でないとした ID を持つ行(noAccountFiles の idLines)、宣言したファイルの外にある ID の一覧と宣言したファイルの ID の、ほかのファイルの行、DB の行の数と利用者の数が合わないこと、削除のフラグと有効期間を見ていない列を持つことと、作った fill-users-env.mjs が --same、--from-file、--each のどれでも secrets/users.env の PASSWORD を埋め、標準出力と標準エラーにパスワードの字を出さないことを、架空の値で確かめる。
// 引数: なし
// 読むもの: このテストと同じフォルダの 見本/集めたアカウントの結果.json と 見本/パスワードの見本.txt(架空の値)、1 つ上の build-outputs.mjs と merge-accounts.mjs と assets/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { templateOf, checkTemplate, htmlOf } from '../build-outputs.mjs';
import { mergeAccounts } from '../merge-accounts.mjs';
import { MASK } from '../read-masked.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'build-outputs.mjs');
const sample = path.join(here, '見本');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-outputs-test-'));
const run = (file, args, input) => spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', input: input ?? '' });

// 架空のパスワードを、見本のファイルから ID ごとに読む(テストの中にパスワードの字を書かないため)
const given = parseEnv(fs.readFileSync(path.join(sample, 'パスワードの見本.txt'), 'utf8'));
const pwById = new Map();
for (const [k, v] of Object.entries(given)) {
  const m = /^E2E_USER_(.+)_ID$/.exec(k);
  if (m) pwById.set(v, given[`E2E_USER_${m[1]}_PASSWORD`]);
}
const allPasswords = [...pwById.values()];
// 出力にパスワードの字が出たかを、値を表示せずに真偽だけで確かめる
const leaks = (r) => allPasswords.some((p) => (r.stdout || '').includes(p) || (r.stderr || '').includes(p));
const readUsers = (dir) => parseEnv(fs.readFileSync(path.join(dir, 'secrets', 'users.env'), 'utf8'));
const passwordsOf = (env) => Object.entries(env).filter(([k]) => k.endsWith('_PASSWORD'));

try {
  const result = JSON.parse(fs.readFileSync(path.join(sample, '集めたアカウントの結果.json'), 'utf8'));
  const { list } = mergeAccounts(result, null, '2026-01-01 09:00');
  const template = templateOf(list);
  assert.deepEqual(checkTemplate(template, list), [], '作った雛形は 3 行の形に合う');
  assert.equal(checkTemplate(template.replace('E2E_USER_ADMIN_PASSWORD=', 'E2E_USER_ADMIN_PASSWORD=x'), list).length, 1, 'PASSWORD の値が空でない雛形は合わない');
  assert.equal(checkTemplate(template.replace(/^E2E_USER_ADMIN_ROLE=.*\n/m, ''), list).length, 1, 'ROLE の行がない雛形は合わない');
  assert.ok(template.includes('E2E_USER_KITA_CLERK_ROLE=北店のclerk'), 'ROLE は「<所属>の<権限>」');
  assert.ok(template.includes('E2E_USER_ADMIN_ROLE=admin\n'), '所属がないときの ROLE は権限だけ');
  const html = htmlOf(list, fs.readFileSync(path.join(here, '..', '..', 'assets', '既存のアカウント.html'), 'utf8'));
  assert.equal((html.match(/<tr><td class="id">/g) || []).length, list.count, 'HTML の表の行の数は一覧の件数と同じ');
  assert.ok(!html.includes('{{'), 'HTML の型の欄がすべて埋まる');
  assert.ok(!html.includes('宣言したファイルの外にある ID の一覧') && !html.includes('DB の行の数と利用者の数が合わない'), '条件に当たらない情報は、HTML に出さない');

  // step 4-1 の表示にある情報を持つ架空の一覧から作った HTML が、それぞれの情報を持つ
  {
    const [first, second] = list.accounts;
    const rich = {
      ...list,
      dbCount: { rows: 7, people: 5 },
      notChecked: ['end_on'],
      notAccountIdLines: ['docs/案内.md:2'],
      scope: { ...list.scope, declared: { path: 'docs/利用者.md', line: 2, quote: 'ログインに使う利用者は、この表に載っているものだけ' } },
      outsideDeclared: [{ id: 'extra-user', source: 'docs/seed.json:2', permission: 'viewer', belong: null, title: null, active: '有効' }, { id: 'extra-user', source: 'DB', permission: 'viewer', belong: '北店', title: null, active: '有効' }],
      otherRowsOfDeclared: [{ id: first.id, source: 'db/old.sql:3', permission: 'manager', belong: '南店', title: '店長', active: '無効' }],
      accounts: list.accounts.map((a) => (a === first ? { ...a, fileOnlyPermissions: ['approver'] } : a === second ? { ...a, noDbPermission: true, fileOnlyPermissions: ['viewer'] } : a)),
    };
    const h = htmlOf(rich, fs.readFileSync(path.join(here, '..', '..', 'assets', '既存のアカウント.html'), 'utf8'));
    assert.equal((h.match(/<tr><td class="id">/g) || []).length, rich.count, '外の ID を足しても、表の行の数は一覧の件数と同じ');
    assert.ok(h.includes('<th>ファイルにだけある権限</th>'), '表が「ファイルにだけある権限」の欄を持つ');
    const rowOf = (id) => h.split('\n').find((l) => l.startsWith(`<tr><td class="id"><code>${id}</code>`)) || '';
    assert.ok(rowOf(first.id).includes('<td>approver</td>'), 'アカウントの行が、ファイルにだけある権限を持つ');
    assert.ok(rowOf(second.id).includes('DB に権限がない') && rowOf(second.id).includes('viewer'), 'DB に権限がないアカウントの行が、そのことと、ファイルにだけある権限を持つ');
    assert.ok(rowOf(list.accounts[2].id).includes('<td>なし</td>'), 'ファイルにだけある権限がないアカウントの欄は「なし」');
    assert.ok(h.includes('宣言したファイル: docs/利用者.md:2「ログインに使う利用者は、この表に載っているものだけ」'), '宣言したファイルのパスと行の番号と引用を持つ');
    assert.ok(h.includes('DB の行の数と利用者の数が合わない: 行 7、利用者 5 人'), 'DB の行の数と利用者の数が合わないことを持つ');
    assert.ok(h.includes('削除のフラグと有効期間を見ていない: 列 end_on'), '削除のフラグと有効期間を見ていない列を持つ');
    assert.ok(h.includes('アカウントの行でないとした、ID を持つ行: docs/案内.md:2'), 'アカウントの行でないとした、ID を持つ行(noAccountFiles の idLines)を持つ');
    assert.ok(h.includes('ファイルにだけある権限を持つ利用者の数: 2 人'), 'ファイルにだけある権限を持つ利用者の数を持つ');
    assert.ok(h.includes('<h2>宣言したファイルの外にある ID の一覧</h2>') && h.includes('<li><code>extra-user</code>: docs/seed.json:2(有効、権限: viewer、所属: なし、区分: なし)、DB(有効、権限: viewer、所属: 北店、区分: なし)</li>'), '宣言したファイルの外にある ID を、出どころを並べた 1 行で持つ');
    assert.ok(h.includes('<h2>宣言したファイルの ID の、ほかのファイルの行(ROLE と区分に入れていない)</h2>') && h.includes(`<li><code>${first.id}</code>: db/old.sql:3(無効、権限: manager、所属: 南店、区分: 店長)</li>`), '宣言したファイルの ID の、ほかのファイルの行を持つ');
    const masked = htmlOf({ ...rich, scope: { ...rich.scope, declared: { path: 'docs/利用者.md', line: 2, quote: `利用者は ${MASK} を除く` } } }, fs.readFileSync(path.join(here, '..', '..', 'assets', '既存のアカウント.html'), 'utf8'));
    assert.ok(masked.includes('<p>宣言したファイル: docs/利用者.md:2</p>') && !masked.includes(MASK.replace(/</g, '&lt;').replace(/>/g, '&gt;')), '伏せた字を持つ宣言の行の引用は出さず、パスと行の番号だけを出す');
  }

  // 4 人(パスワードの見本に ID がある人)だけの一覧と、5 人の一覧で作る
  const four = { ...list, accounts: list.accounts.filter((a) => pwById.has(a.id)), count: 4 };
  const write = (name, l) => { const f = path.join(tmp, name); fs.writeFileSync(f, JSON.stringify(l)); return f; };
  const make = (name, l) => {
    const out = path.join(tmp, name);
    const r = run(script, [write(`${name}.json`, l), out]);
    assert.equal(r.status, 0, `build-outputs.mjs が 0 で終わる(${name})`);
    return out;
  };
  const four1 = make('four-same', four);
  for (const f of ['users.env.template', 'fill-users-env.mjs', 'info/既存のアカウント.html']) {
    assert.ok(fs.existsSync(path.join(four1, f)), `${f} を作る`);
    assert.ok(!allPasswords.some((p) => fs.readFileSync(path.join(four1, f), 'utf8').includes(p)), `${f} はパスワードの字を持たない`);
  }
  assert.equal(run(script, []).status, 2, '引数がないときは 2');

  const fill = (dir) => path.join(dir, 'fill-users-env.mjs');
  const firstPw = allPasswords[0];

  // --same
  let r = run(fill(four1), ['--same'], `${firstPw}\n`);
  assert.equal(r.status, 0, '--same は 0 で終わる');
  assert.ok(!leaks(r), '--same の標準出力と標準エラーはパスワードの字を持たない');
  let env = readUsers(four1);
  assert.equal(passwordsOf(env).length, 4, '--same は 4 人の PASSWORD の行を書く');
  assert.ok(passwordsOf(env).every(([, v]) => v === firstPw), '--same は全員の PASSWORD を同じ値で埋める');
  assert.equal(fs.readFileSync(path.join(four1, 'secrets', '.gitignore'), 'utf8'), '*\n', 'secrets/.gitignore は * の 1 行');

  // 既にあるときの上書きの確認
  const before = fs.readFileSync(path.join(four1, 'secrets', 'users.env'));
  r = run(fill(four1), ['--same'], `n\n${allPasswords[1]}\n`);
  assert.equal(r.status, 1, '上書きに n と答えると 1');
  assert.ok(fs.readFileSync(path.join(four1, 'secrets', 'users.env')).equals(before), '上書きをやめたときは今のまま残す');
  r = run(fill(four1), ['--same'], `y\n${allPasswords[1]}\n`);
  assert.equal(r.status, 0, '上書きに y と答えると 0');
  assert.ok(!leaks(r), '上書きの標準出力と標準エラーはパスワードの字を持たない');
  assert.ok(passwordsOf(readUsers(four1)).every(([, v]) => v === allPasswords[1]), '上書きしたあとは新しい値で埋まる');

  // --from-file
  const four2 = make('four-file', four);
  r = run(fill(four2), ['--from-file', path.join(sample, 'パスワードの見本.txt')]);
  assert.equal(r.status, 0, '--from-file は 0 で終わる');
  assert.ok(!leaks(r), '--from-file の標準出力と標準エラーはパスワードの字を持たない');
  env = readUsers(four2);
  for (const a of four.accounts) assert.ok(env[`E2E_USER_${a.name}_PASSWORD`] === pwById.get(a.id), `--from-file は ${a.id} の PASSWORD を ID で突き合わせて埋める`);

  // --each
  const four3 = make('four-each', four);
  r = run(fill(four3), ['--each'], four.accounts.map((a) => pwById.get(a.id)).join('\n') + '\n');
  assert.equal(r.status, 0, '--each は 0 で終わる');
  assert.ok(!leaks(r), '--each の標準出力と標準エラーはパスワードの字を持たない');
  env = readUsers(four3);
  for (const a of four.accounts) assert.ok(env[`E2E_USER_${a.name}_PASSWORD`] === pwById.get(a.id), `--each は ${a.id} の PASSWORD を順に埋める`);
  assert.ok(passwordsOf(env).every(([, v]) => v !== ''), '--each のあと、PASSWORD が空の利用者は 0 人');

  // 埋まらない利用者が残るとき、空のパスワード、入力が足りないとき、引数の誤り
  const five = make('five-file', list);
  r = run(fill(five), ['--from-file', path.join(sample, 'パスワードの見本.txt')]);
  assert.equal(r.status, 1, 'パスワードのファイルにない ID があるときは 1');
  assert.ok(r.stderr.includes('minami-viewer'), '埋まらない利用者の ID を標準エラーに出す');
  assert.ok(!leaks(r), '埋まらないときの出力もパスワードの字を持たない');
  const empty = make('empty', four);
  assert.equal(run(fill(empty), ['--same'], '\n').status, 1, 'パスワードが空のときは 1');
  assert.ok(!fs.existsSync(path.join(empty, 'secrets', 'users.env')), 'パスワードが空のときは書かない');
  assert.equal(run(fill(empty), ['--each'], `${firstPw}\n`).status, 1, '--each で入力が足りないときは 1');
  assert.equal(run(fill(empty), []).status, 2, '受け取り方がないときは 2');
  assert.equal(run(fill(empty), ['--from-file']).status, 2, '--from-file のパスがないときは 2');
  console.log('build-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
