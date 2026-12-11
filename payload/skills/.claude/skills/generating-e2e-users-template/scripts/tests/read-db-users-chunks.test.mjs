#!/usr/bin/env node
// 目的: read-db-users.mjs が、ファイルから集めた ID で ID の列を絞って読み直すときに、ID を ID_CHUNK 件ずつに分けて問い合わせ、どの分の ID の行も読むことを確かめる。chunksOf は DB のドライバなしで確かめ、分けて読む流れは、ツールのフォルダ(環境変数 E2E_USERS_TOOLS_DIR か、スキルのフォルダの .tools/)に better-sqlite3 があるときだけ、見本の users-table.sql を読み込んだ SQLite で確かめる
// 引数: なし
// 読むもの: このテストと同じフォルダの 見本/(アプリのリポジトリの代わり)、1 つ上の read-db-users.mjs、ツールのフォルダ(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格(ドライバがないときに飛ばしたケースは、標準出力の「飛ばした:」の行で伝える)。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chunksOf, ID_CHUNK, LIMIT } from '../read-db-users.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'read-db-users.mjs');
const tools = process.env.E2E_USERS_TOOLS_DIR || path.join(here, '..', '..', '.tools');
const repo = path.join(here, '見本');

assert.deepEqual(chunksOf(['a', 'b', 'c', 'd', 'e'], 2), [['a', 'b'], ['c', 'd'], ['e']], '2 件ずつに分け、余りを最後の一覧にする');
assert.deepEqual(chunksOf([], 2), [], '空の一覧は、空の一覧の一覧にする');
// SQLite の 1 文のプレースホルダの上限は、3.32.0 より前は 999 なので、それより少なくする
assert.ok(ID_CHUNK > 0 && ID_CHUNK < 999, `1 回に渡す ID の数(${ID_CHUNK})は 999 より少ない`);

let Database = null;
try { Database = createRequire(path.join(tools, 'package.json'))('better-sqlite3'); } catch { Database = null; }
if (!Database) {
  console.log('飛ばした: ツールのフォルダに better-sqlite3 がないので、ID を分けて読むケースを飛ばした');
} else {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-db-users-chunks-test-'));
  try {
    const file = path.join(tmp, 'app.sqlite');
    const d = new Database(file);
    d.exec(fs.readFileSync(path.join(here, '見本', 'users-table.sql'), 'utf8'));
    const ins = d.prepare("INSERT INTO users VALUES (?, 'clerk', NULL, 'active', 'h')");
    // DB の有効な行は 200 件を超える。ファイルの ID と同じ行は、最初の分の 3 件と、最後の分の 1 件
    for (let i = 0; i < LIMIT + 100; i += 1) ins.run(`db-${String(i).padStart(4, '0')}`);
    ins.run('zz-last');
    d.close();
    // ファイルの ID は ID_CHUNK の 2 倍より多く、3 回に分かれる。並べたとき、db-0000 から db-0002 が最初に、zz-last が最後に来る
    const ids = ['db-0000', 'db-0001', 'db-0002', ...Array.from({ length: ID_CHUNK * 2 }, (_, i) => `miss-${String(i).padStart(4, '0')}`), 'zz-last'];
    const db = { table: 'users', columns: { id: 'login_id', permission: 'role', belong: 'store', assignments: null, status: 'status' }, inactiveValues: ['deleted', 'locked'] };
    const resultPath = path.join(tmp, '集めたアカウントの結果.json');
    fs.writeFileSync(resultPath, JSON.stringify({ accounts: ids.map((id) => ({ id })), db }));
    const r = spawnSync(process.execPath, [script, 'SQLite', 'E2E_TEST_READ_DB_URL', resultPath, tools, repo], { encoding: 'utf8', env: { ...process.env, E2E_TEST_READ_DB_URL: file } });
    assert.equal(r.status, 0, `ID を分けて読み直したときは 0 で終わる(${r.stderr})`);
    const out = JSON.parse(fs.readFileSync(path.join(tmp, 'DB の利用者の行.json'), 'utf8'));
    assert.deepEqual(out.rows.map((x) => x.id), ['db-0000', 'db-0001', 'db-0002', 'zz-last'], '最初の分と最後の分の ID の行を読む');
    assert.ok(out.query.includes(`IN (<ファイルから集めた ID ${ids.length} 件を ${ID_CHUNK} 件ずつ 3 回に分けて渡した>)`) && !out.query.includes('?'), `問い合わせの文が、プレースホルダの列でなく、3 回に分けて読んだことを持つ(${out.query})`);
    assert.deepEqual(out.rows.map((x) => [x.evidence[0].part, x.evidence[0].row]), [[1, 1], [1, 2], [1, 3], [3, 1]], '行ごとの根拠は、何回目の分の何行目かを持つ');
    assert.ok(out.rows.every((x) => x.evidence[0].query === out.query), '行ごとの根拠の問い合わせの文は、上の段の文と同じ');
    assert.equal(out.notRead, undefined, '読み直して 200 件以下になったときは、DB を読まなかった理由を書かない');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
console.log('read-db-users-chunks.test.mjs: すべて合格');
