#!/usr/bin/env node
// 目的: 権限の表をつないで読んだ DB の行(権限だけを持ち、所属を持たない)と、同じ ID のファイルのアカウント(所属と権限を持つ)を merge-accounts.mjs がまとめたときに、ROLE が同じ権限を重ねて並べず(「北店のclerk、clerk」にしない)、DB にだけある別の権限は足して並べることを、tidyPairs と、架空の結果の JSON と DB の利用者の行の JSON で流すまとめで確かめる。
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
import { tidyPairs } from '../merge-accounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'merge-accounts-db-permission-only-test-'));
try {
  assert.deepEqual(tidyPairs([['北店', 'clerk'], [null, 'clerk']]), [['北店', 'clerk']], '同じ権限で所属を持つ組があれば、権限だけの組を除く');
  assert.deepEqual(tidyPairs([['北店', 'clerk'], [null, 'manager']]), [['北店', 'clerk'], [null, 'manager']], '別の権限の、権限だけの組は残す');
  assert.deepEqual(tidyPairs([['北店', null], ['北店', 'clerk']]), [['北店', 'clerk']], '同じ所属で権限を持つ組があれば、所属だけの組を除く');
  assert.deepEqual(tidyPairs([[null, 'admin']]), [[null, 'admin']], '組が 1 つなら、そのまま残す');

  const ev = (line) => [{ path: 'db/seed.sql', line, quote: 'x' }];
  fs.writeFileSync(path.join(tmp, '集めたアカウントの結果.json'), JSON.stringify({
    accounts: [
      { id: 'kita-clerk', permission: 'clerk', belong: '北店', assignments: [], status: null, active: '有効', evidence: ev(1) },
      { id: 'minami-clerk', permission: 'clerk', belong: '南店', assignments: [], status: null, active: '有効', evidence: ev(2) },
    ],
    db: { table: 'users', columns: { id: 'login_id', permission: null }, inactiveValues: [], permissionTable: { table: 'user_roles', idColumn: 'user_id', userIdColumn: 'id', permissionColumn: 'role_name' } },
  }));
  fs.writeFileSync(path.join(tmp, 'DB の利用者の行.json'), JSON.stringify({
    query: 'q',
    rows: [
      { id: 'kita-clerk', permission: 'clerk', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 1 }] },
      { id: 'minami-clerk', permission: 'clerk', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 2 }] },
      { id: 'minami-clerk', permission: 'manager', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 3 }] },
      { id: 'db-admin', permission: 'admin', belong: null, assignments: [], status: null, evidence: [{ query: 'q', row: 4 }] },
    ],
  }));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'merge-accounts.mjs'), tmp, '--at', '2026-01-01 09:00'], { encoding: 'utf8' });
  assert.equal(r.status, 0, `まとめは 0(${r.stderr})`);
  const roles = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(tmp, '集めたアカウントの一覧.json'), 'utf8')).accounts.map((a) => [a.id, a.role]));
  assert.equal(roles['kita-clerk'], '北店のclerk', 'ファイルの「所属と権限」と DB の「権限だけ」の同じ権限は、1 つにまとめる');
  assert.equal(roles['minami-clerk'], '南店のclerk、manager', 'DB にだけある別の権限は、権限だけを並べて足す');
  assert.equal(roles['db-admin'], 'admin', 'DB にだけある利用者は、権限だけの ROLE');
  console.log('merge-accounts-db-permission-only.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
