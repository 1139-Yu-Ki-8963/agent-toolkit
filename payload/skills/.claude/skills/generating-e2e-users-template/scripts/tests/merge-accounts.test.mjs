#!/usr/bin/env node
// 目的: merge-accounts.mjs が、同じ ID を 1 件にまとめ、無効の行とユーザーが除いた行(exclude が「はい」)を除き、ROLE を「<所属>の<権限>」(2 つ以上の組は読点で並べる)にし、<名前> の重なりに _2 を足し、ID の文字の順に並べ、0 件で 1 になることを確かめる。
// 引数: なし
// 読むもの: このテストと同じフォルダの 見本/集めたアカウントの結果.json、1 つ上の merge-accounts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pairsOf, roleOf, namesOf } from '../merge-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'merge-accounts.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'merge-accounts-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  fs.copyFileSync(path.join(here, '見本', '集めたアカウントの結果.json'), path.join(tmp, '集めたアカウントの結果.json'));
  fs.writeFileSync(path.join(tmp, 'DB の利用者の行.json'), JSON.stringify({
    query: 'SELECT "login_id" AS "id" FROM "users"',
    rows: [
      { id: 'db-only-auditor', permission: 'auditor', belong: null, assignments: [], status: 'active', evidence: [{ query: 'q', row: 2 }] },
      { id: 'kita-clerk', permission: 'clerk', belong: '北店', assignments: [], status: 'active', evidence: [{ query: 'q', row: 1 }] },
      { id: 'old-clerk', permission: 'clerk', belong: '南店', assignments: [], status: 'active', evidence: [{ query: 'q', row: 3 }] },
    ],
  }));
  const r = run(tmp, '--at', '2026-01-01 09:00');
  assert.equal(r.status, 0, 'まとめは 0 で終わる');
  const list = JSON.parse(fs.readFileSync(path.join(tmp, '集めたアカウントの一覧.json'), 'utf8'));
  assert.deepEqual(list.accounts.map((a) => a.id), ['admin', 'db-only-auditor', 'kita-clerk', 'kita-manager', 'minami-clerk', 'minami-viewer'], 'ID でまとめ、無効の ID を除き、ID の文字の順に並べる');
  const kita = list.accounts.find((a) => a.id === 'kita-clerk');
  assert.equal(kita.role, '北店のclerk', '同じ組は 1 つにする');
  assert.equal(kita.evidence.length, 4, '同じ ID の根拠をすべて持つ');
  assert.deepEqual(kita.assignments, ['A-1', 'A-2'], '割り当てを持つ');
  assert.equal(list.accounts.find((a) => a.id === 'admin').role, 'admin', '所属がないときは権限だけ');
  assert.equal(list.collectedAt, '2026-01-01 09:00', '--at の日時を集めた日時にする');
  assert.equal(list.count, 6, '件数を持つ');
  assert.equal(roleOf(pairsOf(['clerk', 'manager'], ['北店', '南店'])), '北店のclerk、南店のmanager', '同じ長さの配列は順に組にし、読点で並べる');
  assert.equal(roleOf(pairsOf('viewer', ['北店', '南店'])), '北店のviewer、南店のviewer', '所属が 2 つのときは組ごとに並べる');
  assert.deepEqual(namesOf(['a-b', 'a_b', 'c']), ['A_B', 'A_B_2', 'C'], '<名前> が重なるときは _2 を足す');
  const exDir = path.join(tmp, 'exclude');
  fs.mkdirSync(exDir);
  const exResult = JSON.parse(fs.readFileSync(path.join(here, '見本', '集めたアカウントの結果.json'), 'utf8'));
  exResult.accounts.filter((a) => a.id === 'admin').forEach((a) => { a.exclude = 'はい'; });
  fs.writeFileSync(path.join(exDir, '集めたアカウントの結果.json'), JSON.stringify(exResult));
  assert.equal(run(exDir, '--at', '2026-01-01 09:00').status, 0, 'exclude があってもまとめは 0 で終わる');
  assert.ok(!JSON.parse(fs.readFileSync(path.join(exDir, '集めたアカウントの一覧.json'), 'utf8')).accounts.some((a) => a.id === 'admin'), 'exclude が「はい」の ID を除く');
  const none = path.join(tmp, 'none');
  fs.mkdirSync(none);
  fs.writeFileSync(path.join(none, '集めたアカウントの結果.json'), JSON.stringify({ accounts: [], db: null }));
  assert.equal(run(none).status, 1, '0 件のときは 1');
  assert.ok(!fs.existsSync(path.join(none, '集めたアカウントの一覧.json')), '0 件のときは書かない');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('merge-accounts.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
