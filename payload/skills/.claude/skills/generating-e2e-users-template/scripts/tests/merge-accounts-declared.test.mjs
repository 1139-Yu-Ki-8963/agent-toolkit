#!/usr/bin/env node
// 目的: merge-accounts.mjs が、標準出力に一覧の全文でなく要約(件数、ROLE が同じ利用者の数、DB を読まなかった理由、一覧のファイルと表示のファイルのパス)だけを出し、step 4-1 の文面を 1 つ 40 KB 以下で 1000 行以下の表示のファイルに分けて書くことと、宣言したファイルの外の行と DB の行を、足すと決めた ID のほかは「宣言したファイルの外にある ID の一覧」に置くことと、DB で権限を読めた利用者のファイルにだけある権限を ROLE に並べずに「ファイルにだけある権限」に置くことと、DB の行の数と利用者の数が合わないことを表示に出すことと、宣言したファイルの外の行の出どころを、根拠の順によらず、その件だけが引く ID の値を持つ行にすることと、noAccountFiles の idLines に挙げた行を表示に出すことを、架空の結果の JSON と DB の利用者の行の JSON で確かめる
// 引数: なし
// 読むもの: 1 つ上の merge-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitBlocks, mergeAccounts, displayBlocks } from '../merge-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'merge-accounts.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'merge-accounts-declared-test-'));
const ev = (p, line) => [{ path: p, line, quote: 'x' }];
const acc = (id, permission, belong, p, line) => ({ id, permission, belong, assignments: [], status: null, active: '有効', evidence: ev(p, line) });
const run = (dir) => spawnSync(process.execPath, [script, dir, '--at', '2026-01-01 09:00'], { encoding: 'utf8' });
try {
  // 宣言したファイル docs/利用者.md の 2 人と、ほかのファイルの 2 行(宣言の外の ID と、宣言したファイルの ID の別の権限)と、DB の 3 行
  const result = {
    accounts: [acc('kita-clerk', 'clerk', '北店', 'docs/利用者.md', 5), acc('kita-boss', 'manager', '北店', 'docs/利用者.md', 6)],
    outsideDeclared: [acc('extra-user', 'viewer', null, 'db/seed.sql', 3), acc('kita-clerk', 'auditor', null, 'db/seed.sql', 4)],
    declared: { path: 'docs/利用者.md', line: 2, quote: 'ログインに使う利用者は、この表に載っているものだけ' },
    db: { table: 'users', columns: { id: 'login_id', permission: 'role' }, inactiveValues: [], notChecked: ['valid_until_epoch'] },
  };
  fs.writeFileSync(path.join(tmp, '集めたアカウントの結果.json'), JSON.stringify(result));
  fs.writeFileSync(path.join(tmp, 'DB の利用者の行.json'), JSON.stringify({
    query: 'q',
    rowCount: 4,
    peopleCount: 3,
    rows: [
      { id: 'kita-clerk', permission: 'clerk', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 1 }] },
      { id: 'kita-boss', permission: 'clerk', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 2 }] },
      { id: 'db-only', permission: 'admin', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 3 }] },
    ],
  }));
  fs.writeFileSync(path.join(tmp, '集めたアカウントの一覧-009.txt'), '前の回の表示');
  const r = run(tmp);
  assert.equal(r.status, 0, `まとめは 0(${r.stderr})`);
  const summary = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(summary).sort(), ['count', 'dbCount', 'dbNotRead', 'notChecked', 'declared', 'displayFiles', 'fileOnlyPermissionCount', 'listFile', 'otherRowsOfDeclaredCount', 'outsideDeclaredCount', 'sameRoleCount'].sort(), '標準出力は要約の欄だけを持つ');
  assert.ok(!r.stdout.includes('evidence'), '標準出力は、一覧の全文(根拠)を持たない');
  assert.equal(summary.count, 2, '宣言したファイルの 2 人だけをまとめる');
  assert.equal(summary.outsideDeclaredCount, 2, '宣言したファイルにない ID(extra-user と db-only)を、ID の数で数える');
  assert.equal(summary.otherRowsOfDeclaredCount, 1, '宣言したファイルの ID の、ほかのファイルの行(kita-clerk の auditor)を別に数える');
  assert.equal(summary.fileOnlyPermissionCount, 1, 'ファイルにだけある権限を持つ利用者は 1 人');
  assert.ok(!fs.existsSync(path.join(tmp, '集めたアカウントの一覧-009.txt')), '前の回の表示のファイルを消す');
  const list = JSON.parse(fs.readFileSync(summary.listFile, 'utf8'));
  const boss = list.accounts.find((a) => a.id === 'kita-boss');
  assert.equal(boss.role, '北店のclerk', 'DB の権限にないファイルの権限(manager)を ROLE に並べず、所属は DB の権限と組み合わせる');
  assert.deepEqual(boss.fileOnlyPermissions, ['manager'], 'DB の権限にないファイルの権限を、ファイルにだけある権限に置く');
  assert.equal(list.accounts.find((a) => a.id === 'kita-clerk').role, '北店のclerk', '宣言の外のファイルの行の権限(auditor)を足さない');
  const display = summary.displayFiles.map((f) => fs.readFileSync(f, 'utf8')).join('');
  for (const s of ['宣言したファイル: docs/利用者.md:2', '**宣言したファイルの外にある ID の一覧**', '- extra-user: db/seed.sql:3(有効、権限: viewer', '- db-only: DB(有効', '**宣言したファイルの ID の、ほかのファイルの行**', '- kita-clerk: db/seed.sql:4(有効、権限: auditor', '- ファイルにだけある権限: manager', 'DB の行の数と利用者の数が合わない: 行 4、利用者 3 人', 'ファイルにだけある権限を持つ利用者の数: 1 人', '**KITA_BOSS**', '削除のフラグと有効期間を見ていない: 列 valid_until_epoch']) assert.ok(display.includes(s), `表示のファイルが「${s}」を持つ`);

  // ユーザーが足すと決めた ID は、宣言の外の行も DB の行もまとめる
  const add = path.join(tmp, 'add');
  fs.mkdirSync(add);
  fs.writeFileSync(path.join(add, '集めたアカウントの結果.json'), JSON.stringify({ ...result, includeIds: ['extra-user', 'db-only'] }));
  fs.copyFileSync(path.join(tmp, 'DB の利用者の行.json'), path.join(add, 'DB の利用者の行.json'));
  const r2 = run(add);
  assert.equal(r2.status, 0, `足すと決めた ID があっても 0(${r2.stderr})`);
  const s2 = JSON.parse(r2.stdout);
  assert.equal(s2.count, 4, '足すと決めた 2 人をまとめる');
  assert.equal(s2.outsideDeclaredCount, 0, '足すと決めた ID は、宣言したファイルの外にある ID の一覧に残らない');
  assert.equal(s2.otherRowsOfDeclaredCount, 1, '足さなかった行(kita-clerk の auditor)は残る');

  // 宣言したファイルの ID が、ほかのファイルで無効のときは、黙って捨てずに「無効」と添えて見せる
  const dead = path.join(tmp, 'dead');
  fs.mkdirSync(dead);
  fs.writeFileSync(path.join(dead, '集めたアカウントの結果.json'), JSON.stringify({ ...result, db: null, outsideDeclared: [{ ...acc('kita-boss', 'manager', '北店', 'db/seed.sql', 9), status: 'deleted', active: '無効' }] }));
  const s4 = JSON.parse(run(dead).stdout);
  assert.ok(s4.displayFiles.map((f) => fs.readFileSync(f, 'utf8')).join('').includes('- kita-boss: db/seed.sql:9(無効'), 'ほかのファイルで無効の行を、無効と添えて見せる');

  // 宣言がないときは、すべての行をまとめ、宣言したファイルの外にある ID の一覧を出さない
  const none = path.join(tmp, 'none');
  fs.mkdirSync(none);
  fs.writeFileSync(path.join(none, '集めたアカウントの結果.json'), JSON.stringify({ accounts: result.accounts, db: null }));
  const r3 = run(none);
  const s3 = JSON.parse(r3.stdout);
  assert.equal(s3.declared, null, '宣言がないときは null');
  assert.ok(!s3.displayFiles.map((f) => fs.readFileSync(f, 'utf8')).join('').includes('宣言したファイルの外にある ID の一覧'), '宣言がないときは、外の一覧を出さない');

  // DB に行があり権限が 1 つもない利用者(read-db-users.mjs が noRoleIds に書いた ID)は、ファイルの権限をすべてファイルにだけある権限に置き、「DB に権限がない」と出す
  const noPerm = path.join(tmp, 'no-perm');
  fs.mkdirSync(noPerm);
  fs.writeFileSync(path.join(noPerm, '集めたアカウントの結果.json'), JSON.stringify({ accounts: [acc('kita-clerk', 'clerk', '北店', 'db/seed.sql', 1), acc('other', 'admin', null, 'db/seed.sql', 2)], db: result.db }));
  fs.writeFileSync(path.join(noPerm, 'DB の利用者の行.json'), JSON.stringify({ query: 'q', rows: [{ id: 'other', permission: 'admin', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 1 }] }], noRoleIds: ['kita-clerk'] }));
  const s5 = JSON.parse(run(noPerm).stdout);
  const l5 = JSON.parse(fs.readFileSync(s5.listFile, 'utf8'));
  const k5 = l5.accounts.find((a) => a.id === 'kita-clerk');
  assert.deepEqual([k5.role, k5.fileOnlyPermissions, k5.noDbPermission], ['北店', ['clerk'], true], `DB に権限がない利用者は、ファイルの権限を ROLE に並べない(${JSON.stringify(k5)})`);
  assert.equal(l5.accounts.find((a) => a.id === 'other').noDbPermission, false, 'DB の権限を持つ利用者は「DB に権限がない」にしない');
  assert.ok(s5.displayFiles.map((f) => fs.readFileSync(f, 'utf8')).join('').includes('- DB に権限がない'), '表示に「DB に権限がない」を出す');

  // 表示のファイルは、塊を分けずに 1000 行以下と 40 KB 以下に分ける
  const blocks = Array.from({ length: 300 }, (_, i) => [`**A${i}**`, '- ID: x', '- ROLE: y', '']);
  const parts = splitBlocks(blocks);
  assert.ok(parts.length >= 2 && parts.every((t) => t.split('\n').length - 1 <= 1000 && Buffer.byteLength(t) <= 40 * 1024), '1 つ 1000 行以下と 40 KB 以下に分ける');
  assert.ok(parts.every((t) => t.startsWith('**A')), '塊の途中で分けない');
  // 宣言したファイルの外の行の出どころは、根拠の順によらず、ほかの件が共有しない、ID の値を持つ行とする(ID と同じ字を持つ権限の表の行を出どころにしない)
  {
    const lookup = { path: 'docs/権限.md', line: 3, quote: '| 1 | admin |' };
    const inRow = { id: 'admin', permission: 'admin', belong: '北店', assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/利用者.md', line: 5, quote: '| admin | 1 | 北店 |' }, lookup] };
    const outRow = { id: 'admin', permission: 'admin', belong: null, assignments: [], status: null, active: '有効', evidence: [lookup, { path: 'docs/seed.json', line: 2, quote: '"loginId": "admin"' }] };
    const { list } = mergeAccounts({ accounts: [inRow], outsideDeclared: [outRow], declared: { path: 'docs/利用者.md', line: 1, quote: 'x' } }, null, '2026-01-01 09:00');
    assert.deepEqual(list.otherRowsOfDeclared.map((o) => o.source), ['docs/seed.json:2'], '権限の行を先に置いても、外の行の出どころは、その件だけが引く行');
  }
  // noAccountFiles の idLines に挙げた行を、step 4-1 の表示の前置きに出す
  {
    const row = { id: 'kita-clerk', permission: 'clerk', belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'db/seed.sql', line: 4, quote: "('kita-clerk'" }] };
    const { list } = mergeAccounts({ accounts: [row], noAccountFiles: ['docs/手順.md', { path: 'docs/案内.md', idLines: [2, 5] }] }, null, '2026-01-01 09:00');
    assert.deepEqual(list.notAccountIdLines, ['docs/案内.md:2', 'docs/案内.md:5'], '一覧が、idLines の行を持つ');
    assert.ok(displayBlocks(list).flat().includes('アカウントの行でないとした、ID を持つ行: docs/案内.md:2、docs/案内.md:5(この行のアカウントは、雛形に入れていない)'), 'step 4-1 の表示が、idLines の行を出す');
    const { list: none } = mergeAccounts({ accounts: [row], noAccountFiles: ['docs/手順.md'] }, null, '2026-01-01 09:00');
    assert.ok(!displayBlocks(none).flat().some((l) => l.startsWith('アカウントの行でないとした')), 'idLines がないときは出さない');
  }
  console.log('merge-accounts-declared.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
