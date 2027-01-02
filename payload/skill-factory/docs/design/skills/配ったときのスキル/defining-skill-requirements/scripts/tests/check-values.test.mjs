#!/usr/bin/env node
// 目的: check-values.mjs が、値の抜け、空の値、知らない値を 1 で止め、0 件を許す一覧を通すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-values.mjs 
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-values.mjs');
const run = (t, step, value) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-values-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, '値.json');
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  return spawnSync(process.execPath, [script, step, file], { encoding: 'utf8' });
};
const good = { 項目の振り分け: [{ 番号: '1' }], まとめた文: '経理へ送る。', 読みの候補の一覧: [] };

test('値がそろえば 0。一覧は 0 件でもよい', (t) => {
  assert.equal(run(t, '3-1', good).status, 0);
  assert.equal(run(t, '4-3', { 最初の問いの一覧: [] }).status, 0);
});
test('値の抜け、空の値、知らない値は 1', (t) => {
  const { まとめた文, ...missing } = good;
  assert.match(run(t, '3-1', missing).stderr, /\/まとめた文: 値がない/);
  assert.match(run(t, '3-1', { ...good, まとめた文: ' ' }).stderr, /\/まとめた文: 値が空/);
  assert.match(run(t, '3-1', { ...good, 項目の振り分け: [] }).stderr, /\/項目の振り分け: 値が空/);
  const extra = run(t, '3-1', { ...good, 余り: 1 });
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /\/余り: この step の値でない/);
});
test('引数の誤りは 2、読めない JSON は 3', (t) => {
  assert.equal(run(t, '9-9', good).status, 2);
  assert.equal(run(t, '3-1', '{').status, 3);
});
