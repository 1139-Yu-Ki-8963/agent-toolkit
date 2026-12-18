#!/usr/bin/env node
// 目的: load-ledger-db.mjs が、入力の JSON をメモリの上の DB に読み込み、行数を出し、DB のファイルを残さないかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLedgerDb } from '../load-ledger-db.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'load-ledger-db.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'load-ledger-db-'));
try {
  const e = (キー, 工程) => ({ キー, 文書の番号: キー, 工程, 文書: 'a.md', 行: 1, 見出しの道筋: '', 中身: `${キー} の中身`, 中身の指紋: 'contentHash/v1:00' });
  const input = { 仕様のトレーサビリティの記載: [e('R-01', '要件'), e('B-01', '基本設計')], 今の記載: [e('R-01', '要件')], つながり: [{ 識別: 'a'.repeat(16), 上流のキー: 'R-01', 下流のキー: 'B-01', 出どころ: '番号', 上流の指紋: 'x', 下流の指紋: 'y' }], 承認: [], 下流に無いと承認したもの: [] };
  const db = openLedgerDb(input);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ledger_entries').get().n, 2);
  assert.equal(db.prepare('SELECT layer_no AS n FROM current_entries').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM links').get().n, 1);
  assert.equal(db.prepare('SELECT non_spec AS n FROM current_entries').get().n, 0, '印がない記載は 0');
  db.close();
  const db2 = openLedgerDb({ ...input, 今の記載: [{ ...e('R-01', '要件'), 仕様でない: true }], 上流に無いと承認したもの: [{ 識別: 'b'.repeat(16), 下流のキー: 'B-01', 下流の指紋: 'z' }], 変わったかもしれない組: [{ 旧キー: 'K-1', 新キー: 'K-2' }], 変わったかもしれない見出し: [{ 旧キー: ['K-3', 'K-4'], 新キー: ['K-5'] }] });
  assert.equal(db2.prepare('SELECT non_spec AS n FROM current_entries').get().n, 1, '印がある記載は 1');
  assert.equal(db2.prepare('SELECT down_key AS k FROM no_upstream').get().k, 'B-01');
  assert.equal(db2.prepare('SELECT old_key AS k FROM changed_pairs').get().k, 'K-1');
  assert.deepEqual(db2.prepare('SELECT side, key FROM changed_head_keys ORDER BY key').all().map((r) => `${r.side}:${r.key}`), ['old:K-3', 'old:K-4', 'new:K-5']);
  db2.close();
  const file = path.join(tmp, 'in.json');
  fs.writeFileSync(file, JSON.stringify(input));
  const before = fs.readdirSync(tmp).sort();
  const r = spawnSync(process.execPath, [script, file], { encoding: 'utf8', cwd: tmp });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ledger_entries: 2, current_entries: 1, links: 1, approvals: 0, no_downstream: 0, no_upstream: 0, changed_pairs: 0, changed_head_keys: 0 });
  assert.deepEqual(fs.readdirSync(tmp).sort(), before, 'DB のファイルを残さない');
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2, '引数の誤りは 2');
  console.log('load-ledger-db.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
