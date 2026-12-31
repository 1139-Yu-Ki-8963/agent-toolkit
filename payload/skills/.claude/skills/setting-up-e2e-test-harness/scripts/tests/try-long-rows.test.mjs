#!/usr/bin/env node
// 目的: test-env.mjs の long-rows が、1 万字の 2 行を受け付ける列で 0、長さの制限で受け付けない列、ない列、project の DB で 5、引数の誤りとない DB で 2 になり、試した行を残さず、決まった値だけを受ける必須の列を今ある行の値で満たすかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-env.mjs の long-rows と 決まり/まとめ.sql/write-db-crud.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-env.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'try-long-rows-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const file = path.join(tmp, 't.db');
const d = new DatabaseSync(file);
d.exec(`CREATE TABLE notes (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, qty INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE short (id INTEGER PRIMARY KEY, body TEXT NOT NULL CHECK (length(body) < 100));
CREATE TABLE kinds (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('a', 'b')), body TEXT);
INSERT INTO kinds (kind, body) VALUES ('a', 'x');`);
d.close();
const count = (t) => { const x = new DatabaseSync(file); try { return x.prepare(`SELECT count(*) n FROM ${t}`).get().n; } finally { x.close(); } };
const run = (col, x = {}) => {
  const f = path.join(tmp, 'info.json');
  fs.writeFileSync(f, JSON.stringify({ categories: { データ: { db: { kind: { value: 'sqlite' }, command: { value: 't.db' }, checkColumn: { value: col }, ...x } } } }));
  return spawnSync(process.execPath, [script, 'long-rows', f, tmp], { encoding: 'utf8' });
};

test('一意の必須の列を持つ表でも 2 行を受け付けて 0、行を残さない', () => {
  const r = run('notes: body');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.deepEqual(JSON.parse(r.stdout), { 表: 'notes', 列: 'body', 受け付けた: 'はい', 理由: 'なし' });
  assert.equal(count('notes'), 0);
});

test('決まった値だけを受ける必須の列は、今ある行の値で満たす', () => {
  const r = run('kinds: body');
  assert.equal(r.status, 0, r.stdout);
  assert.equal(count('kinds'), 1);
});

test('長さの制限、ない列、形の違う値、project は 5 で理由を持つ', () => {
  const r = run('short: body');
  assert.equal(r.status, 5); assert.match(JSON.parse(r.stdout).理由, /CHECK/);
  assert.equal(count('short'), 0);
  assert.match(JSON.parse(run('notes: nothing').stdout).理由, /テスト用の DB にない/);
  assert.equal(run('notes').status, 5);
  assert.match(JSON.parse(run('notes: body', { kind: { value: 'project' } }).stdout).理由, /試していない/);
});

test('ない DB のファイルと引数の誤りは 2 で、理由の 2 行を出す', () => {
  const r = run('notes: body', { command: { value: 'ない.db' } });
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(spawnSync(process.execPath, [script, 'long-rows']).status, 2);
});
