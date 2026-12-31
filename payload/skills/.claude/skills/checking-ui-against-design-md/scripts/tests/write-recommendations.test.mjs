#!/usr/bin/env node
// 目的: references/勧める案を足す.sql(書き出す.mjs で実行)が、決めてもらう指摘の結果に 勧める案 と 勧める理由 を一覧の JSON へ書き足し(形の確かめに合う)、最後の行に件数の JSON を出して終了コード 0 になることと、勧める案.json がないときと引数がないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: references/勧める案を足す.sql、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, rankOptions, recommend, run, resultsOf } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
// 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
function prepared(withChoice) {
  const w = world('write-recommendations');
  worlds.push(w);
  const r = round(w);
  const items = [finding(w, 'Colors-01', 3)];
  if (withChoice) items.push(finding(w, 'Colors-01', 5, { decision_needed: true, fix_after: ['案 1 の文', '案 2 の文'] }));
  assert.equal(checkAndWrite(w, r, items).status, 0);
  assert.equal(rankOptions({ findings: path.join(r.tmp, '一覧の指摘.json'), vars: path.join(r.tmp, 'CSSの変数.json'), design: w.design, out: path.join(r.tmp, '勧める案.json') }).status, 0);
  return r;
}

test('決めてもらう指摘の結果にだけ、勧める案と勧める理由を書き足し、最後の行に件数の JSON を出して終了コード 0', { skip: AJV_SKIP }, () => {
  const r = prepared(true);
  const x = recommend(r.tmp, r.listFile);
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(JSON.parse(x.stdout.trim().split('\n').at(-1)), { 指摘の数: 2, 決めてもらうことの数: 1 });
  const [plain, choice] = resultsOf(r.listFile).map((res) => res.properties);
  assert.equal('勧める案' in plain, false);
  assert.equal(choice.勧める案, 1);
  assert.ok(choice.勧める理由.length > 0);
});

test('決めてもらう指摘がないときは、一覧の JSON に勧める案を書かず、件数の JSON の決めてもらうことの数が 0', { skip: AJV_SKIP }, () => {
  const r = prepared(false);
  const x = recommend(r.tmp, r.listFile);
  assert.equal(x.status, 0, x.stderr);
  assert.deepEqual(JSON.parse(x.stdout.trim().split('\n').at(-1)), { 指摘の数: 1, 決めてもらうことの数: 0 });
  assert.equal(fs.readFileSync(r.listFile, 'utf8').includes('勧める案'), false);
});

test('勧める案.json がないときは、終了コード 2 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  const r = prepared(true);
  fs.rmSync(path.join(r.tmp, '勧める案.json'));
  const x = recommend(r.tmp, r.listFile);
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const x = run('../../共通/scripts/shared/書き出す.mjs', '../references/勧める案を足す.sql');
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
});
