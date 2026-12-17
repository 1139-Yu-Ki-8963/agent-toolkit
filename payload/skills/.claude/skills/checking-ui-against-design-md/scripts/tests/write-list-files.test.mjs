#!/usr/bin/env node
// 目的: write-list-files.mjs が、一時フォルダの 一覧の中身.md を書く先のフォルダに写し、同じフォルダに 1 ファイルの HTML を書いて、「書いた: <パス>」の行を Markdown、HTML の順に出すことと、一覧の中身.md がないときと引数がないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-list-files.mjs、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, run, renderAll } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
const mk = () => { const w = world('write-list-files'); worlds.push(w); return w; };

test('最初の照合は、指摘の一覧.md と指摘の一覧.html を書き、書いた行を Markdown、HTML の順に出す', () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const x = run('write-list-files.mjs', r.tmp);
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(x.stdout.trim().split('\n'), [`書いた: ${path.join(w.results, '指摘の一覧.md')}`, `書いた: ${path.join(w.results, '指摘の一覧.html')}`]);
  assert.equal(fs.readFileSync(path.join(w.results, '指摘の一覧.md'), 'utf8'), fs.readFileSync(path.join(r.tmp, '一覧の中身.md'), 'utf8'));
});

test('調べ直しは、調べ直しの結果.md と調べ直しの結果.html を書く', () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
  const r2 = round(w, { recheck: true });
  assert.equal(checkAndWrite(w, r2, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(renderAll(w, r2).status, 0);
  assert.ok(fs.existsSync(path.join(w.results, '調べ直し-2', '調べ直しの結果.md')) && fs.existsSync(path.join(w.results, '調べ直し-2', '調べ直しの結果.html')));
});

test('一覧の中身.md がないときと引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, []);
  const x = run('write-list-files.mjs', r.tmp);
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
  const y = run('write-list-files.mjs');
  assert.equal(y.status, 2);
  assert.match(y.stderr, TWO_LINES);
});
