#!/usr/bin/env node
// 目的: check-written.mjs が、書く一覧のすべての書く先が一時フォルダの中の中身と同じときに 0、違うかないときと書く一覧を読めないときに 1 と中止の 2 行、引数の誤りで 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-written.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'check-written.mjs'), ...a], { encoding: 'utf8' });
let count = 0;
// 書く中身 1 件と書く一覧を持つ一時フォルダを作る。written が null のときは、書く先を作らない
const setup = (written) => {
  const w = path.join(tmp, `case-${++count}`);
  fs.mkdirSync(path.join(w, '書く中身'), { recursive: true });
  const content = path.join(w, '書く中身', 'テスト計画書.md');
  fs.writeFileSync(content, '# テスト計画書\n\n## シナリオテストの表\n');
  const target = path.join(w, 'plan', 'テスト計画書.md');
  if (written !== null) { fs.mkdirSync(path.dirname(target)); fs.writeFileSync(target, written); }
  fs.writeFileSync(path.join(w, '書く一覧.json'), JSON.stringify({ 書く一覧: [{ 書く先: target, 中身のパス: content, 既にある: true }], 変更なし: [], 書き換えの有無: '書いた' }));
  return w;
};

test('書く先が書く中身と 1 字も違わないときは 0', () => {
  const r = run(setup('# テスト計画書\n\n## シナリオテストの表\n'));
  assert.equal(r.status, 0, r.stderr);
});

test('書く先が違うか、ないときは、終了コード 1 と中止の 2 行', () => {
  const r = run(setup('# テスト計画書\n\n## シナリオテストの表'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*テスト計画書\.md の中身が、一時フォルダの中の書く中身と違うか、ない。\nユーザーが次にすること: /);
  assert.equal(run(setup(null)).status, 1);
});

test('書く一覧を読めないときは 1、引数の誤りは 2', () => {
  const w = path.join(tmp, 'empty');
  fs.mkdirSync(w);
  assert.equal(run(w).status, 1);
  assert.equal(run().status, 2);
  assert.equal(run(w, 'x').status, 2);
});
