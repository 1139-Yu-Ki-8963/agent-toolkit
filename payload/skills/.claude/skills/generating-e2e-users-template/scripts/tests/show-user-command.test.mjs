#!/usr/bin/env node
// 目的: show-user-command.mjs が、使う人が実行するコマンドの 5 行と、step 4-1 と同じ条件の前置きの行(読んだ問い合わせと宣言したファイルの行を除く)と、宣言したファイルの外にある ID の数の行を出すことと、一覧がないときと引数の誤りで、中止の 2 行と終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-user-command.mjs と merge-accounts.mjs、tests/見本/集めたアカウントの結果.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-user-command.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-user-command-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
let n = 0;
const tmpWith = (list) => {
  const d = path.join(base, `case-${++n}`);
  fs.mkdirSync(d);
  if (list) fs.writeFileSync(path.join(d, '集めたアカウントの一覧.json'), JSON.stringify(list));
  return d;
};

test('見本の一覧で、コマンドの 5 行を出し、出力先のフォルダの末尾の / を重ねない', () => {
  const d = tmpWith(null);
  fs.copyFileSync(path.join(here, '見本', '集めたアカウントの結果.json'), path.join(d, '集めたアカウントの結果.json'));
  assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'merge-accounts.mjs'), d, '--at', '2026-01-01 09:00']).status, 0);
  const r = run(d, 'projects/sample-shop/e2e/');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').slice(0, 5), [
    '使う人が実行するコマンド',
    'node "projects/sample-shop/e2e/fill-users-env.mjs" --same',
    'ほかの受け取り方: --from-file "パスワードのファイルのパス"(E2E_USER_<名前>_ID と _PASSWORD を持つファイルから ID で突き合わせて写す)、--each(利用者ごとに順に聞く)',
    '利用者のファイルの雛形: projects/sample-shop/e2e/users.env.template',
    '集めたアカウントの一覧の HTML: projects/sample-shop/e2e/info/既存のアカウント.html',
  ]);
});

test('前置きの行は step 4-1 と同じ字で出し、読んだ問い合わせと宣言したファイルの行は出さず、宣言したファイルの外にある ID の数を足す', () => {
  const list = {
    accounts: [{ fileOnlyPermissions: ['manager'] }],
    scope: { dbNotRead: { reason: '利用者の表がない', fix: '利用者の表の名前を確かめる' }, query: 'SELECT 1', declared: { path: 'docs/利用者.md', line: 3, quote: 'x' } },
    sameRoleCount: 2,
    dbCount: { rows: 3, people: 2 },
    notChecked: ['end_on'],
    outsideIdCount: 4,
  };
  const r = run(tmpWith(list), 'out');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n').slice(5);
  assert.deepEqual(lines, [
    'DB を読まなかった理由: 利用者の表がない',
    '直し方: 利用者の表の名前を確かめる',
    'ROLE が同じ利用者の数: 2 人(区分を足したあとも ROLE がほかの利用者と同じで、ROLE で役割を区別できない利用者)',
    'DB の行の数と利用者の数が合わない: 行 3、利用者 2 人(利用者の表に、同じ利用者の行が 2 つ以上ある。有効期間ごとの行など)',
    '削除のフラグと有効期間を見ていない: 列 end_on(この列の値で無効の利用者を除いていない)',
    'ファイルにだけある権限を持つ利用者の数: 1 人(ファイルの権限が、DB のその利用者の権限にないので、ROLE に並べていない)',
    '宣言したファイルの外にある ID の数: 4(雛形に入れていない)',
  ]);
});

test('一覧がないときと引数の誤りは、中止の 2 行と終了コード 2', () => {
  for (const r of [run(tmpWith(null), 'out'), run()]) {
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  }
});
