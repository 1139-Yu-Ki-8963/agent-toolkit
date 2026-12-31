#!/usr/bin/env node
// 目的: step 8-4(HTMLを作る.mjs と 決まり/一覧の画面.json)が、一覧の JSON と同じフォルダに 1 ファイルの HTML だけを書き(Markdown を書かない)、「書いた: <パス>」の 1 行を出すことと、勧める案を足す前の一覧の JSON と引数がないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の shared/HTMLを作る.mjs と 決まり/一覧の画面.json、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, run, writeHtml, renderAll } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
// 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
const mk = () => { const w = world('write-list-files'); worlds.push(w); return w; };

test('最初の突き合わせは、指摘の一覧.html だけを書き、書いた行を 1 行出し、指摘の一覧.md を書かない', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const x = writeHtml(r.tmp, r.listFile);
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(x.stdout.trim().split('\n'), [`書いた: ${path.join(w.results, '指摘の一覧.html')}`]);
  assert.deepEqual(fs.readdirSync(w.results).filter((n) => n.endsWith('.md')), []);
});

test('調べ直しは、調べ直しの結果.html を書く', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3)]);
  const r2 = round(w, { recheck: true });
  assert.equal(checkAndWrite(w, r2, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(renderAll(w, r2).status, 0);
  assert.ok(fs.existsSync(path.join(w.results, '調べ直し-2', '調べ直しの結果.html')));
  assert.equal(fs.existsSync(path.join(w.results, '調べ直し-2', '調べ直しの結果.md')), false);
});

test('勧める案を足す前の一覧の JSON(決めてもらう指摘に勧める案がない)と引数がないときは、終了コード 2 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, [finding(w, 'Colors-01', 5, { decision_needed: true, fix_after: ['案 1 の文', '案 2 の文'] })]);
  const x = writeHtml(r.tmp, r.listFile);
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
  const y = run('../../共通/scripts/shared/HTMLを作る.mjs');
  assert.equal(y.status, 2);
  assert.match(y.stderr, TWO_LINES);
});
