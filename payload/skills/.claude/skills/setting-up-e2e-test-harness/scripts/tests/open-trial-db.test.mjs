#!/usr/bin/env node
// 目的: test-env.mjs の openTrialDb が、sqlite の DB を開いて操作と接続を返し、close で一時のファイルを消し、project で null を返し、接続の形の誤りとない DB のファイルで Error を投げるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-env.mjs と 決まり/まとめ.sql/write-db-crud.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openTrialDb } from '../test-env.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'open-trial-db-'));
// 並んで流れるほかのテストの一時フォルダを数えないように、このテストだけの置き場にする。
process.env.TMPDIR = tmp;
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const d = new DatabaseSync(path.join(tmp, 't.db')); d.exec('CREATE TABLE a (n TEXT)'); d.close();
const info = (kind, command) => ({ categories: { データ: { db: { kind: { value: kind }, command: { value: command } } } } });

test('sqlite: e2e のフォルダからのパスで開き、close で一時のファイルを消す', async () => {
  const before = fs.readdirSync(process.env.TMPDIR || os.tmpdir()).filter((f) => f.startsWith('e2e-trial-db-')).length;
  const db = await openTrialDb(info('sqlite', 't.db'), tmp);
  assert.equal(db.ops.countWhere(db.conn, 'a'), 0);
  db.close();
  assert.equal(fs.readdirSync(process.env.TMPDIR || os.tmpdir()).filter((f) => f.startsWith('e2e-trial-db-')).length, before);
});

test('postgres は配列の接続を受け、配列でない接続、ない DB のファイル、知らない種類は Error、project は null', async () => {
  const db = await openTrialDb(info('postgres', '["psql", "-X"]'), tmp);
  assert.deepEqual(db.conn, { kind: 'postgres', psql: ['psql', '-X'] });
  db.close();
  await assert.rejects(openTrialDb(info('postgres', 'psql -X'), tmp), /JSON の配列/);
  await assert.rejects(openTrialDb(info('sqlite', 'ない.db'), tmp), /がない/);
  await assert.rejects(openTrialDb(info('oracle', 'x'), tmp), /どれでもない/);
  assert.equal(await openTrialDb(info('project', 'x'), tmp), null);
});
