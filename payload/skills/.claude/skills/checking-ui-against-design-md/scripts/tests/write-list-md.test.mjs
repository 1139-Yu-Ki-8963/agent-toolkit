#!/usr/bin/env node
// 目的: write-list-md.mjs が、一覧の JSON(SARIF)と一時フォルダのファイルから、一時フォルダの 一覧の中身.md を書き、最後の行に件数の JSON を出して終了コード 0 になることと、読めないファイルがあるときと引数がないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-list-md.mjs、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, run } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
function prepared() {
  const w = world('write-list-md');
  worlds.push(w);
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(run('rank-options.js', '--findings', path.join(r.tmp, '一覧の指摘.json'), '--design', w.design, '--css-vars', path.join(r.tmp, 'CSSの変数.json'), '--out', path.join(r.tmp, '勧める案.json')).status, 0);
  return r;
}

test('一覧の中身.md を書き、最後の行に件数の JSON を出して終了コード 0', () => {
  const r = prepared();
  const x = run('write-list-md.mjs', r.tmp);
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(JSON.parse(x.stdout.trim().split('\n').at(-1)), { 指摘の数: 1, 決めてもらうことの数: 0 });
  assert.match(fs.readFileSync(path.join(r.tmp, '一覧の中身.md'), 'utf8'), /^# 指摘の一覧\n/);
});

test('勧める案.json か一覧の JSON がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = prepared();
  fs.rmSync(path.join(r.tmp, '勧める案.json'));
  const x = run('write-list-md.mjs', r.tmp);
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const x = run('write-list-md.mjs');
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
});
