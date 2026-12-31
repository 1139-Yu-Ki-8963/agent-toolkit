#!/usr/bin/env node
// 目的: 決まり/settle-judgement.sql のテスト。多数の決め方と、3 人目へ回す条件を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/settle-judgement.sql、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { read, runSettle, sampleRoot, write } from './fixture.mjs';

const answers = (ids, f) => ({ 判定: ids.map((番号, i) => ({ 番号, 答え: f(i), 理由: 'r' })) });
test('2 件そろった答えを選び、そろわないときは 3 人目へ回す', { skip: AJV_SKIP }, async (t) => {
  const { tmp, found } = await sampleRoot(t);
  const ids = found.候補.map((c) => c.番号);
  const put = (...each) => each.forEach((a, n) => write(path.join(tmp, `判定者の答え-${n + 1}.json`), answers(ids, () => a)));
  put('はい', 'はい');
  assert.equal(runSettle(tmp).code, 0);
  assert.deepEqual(read(path.join(tmp, '決まった候補の一覧.json')).指摘, ids);
  put('はい', 'いいえ');
  assert.equal(runSettle(tmp).code, 6);
  put('はい', 'いいえ', 'いいえ');
  assert.equal(runSettle(tmp).code, 7);
  assert.deepEqual(read(path.join(tmp, '決まった候補の一覧.json')).対象外.map((x) => x.番号), ids);
});
test('3 人の答えが割れた候補と「決まらない」が多数の候補は、人が決める件にする', { skip: AJV_SKIP }, async (t) => {
  const { tmp, found } = await sampleRoot(t);
  const ids = found.候補.map((c) => c.番号);
  write(path.join(tmp, '判定者の答え-1.json'), answers(ids, (i) => (i === 0 ? 'はい' : 'いいえ')));
  write(path.join(tmp, '判定者の答え-2.json'), answers(ids, (i) => (i < 2 ? '決まらない' : 'いいえ')));
  write(path.join(tmp, '判定者の答え-3.json'), answers(ids.slice(0, 2), () => '決まらない'));
  assert.equal(runSettle(tmp).code, 0);
  assert.deepEqual(read(path.join(tmp, '決まった候補の一覧.json')).人が決める件, ids.slice(0, 2));
});
test('割れたら終了コード 6 で指示文を書き、3 人目の答えで決まる。全員が「いいえ」なら 7', { skip: AJV_SKIP }, async (t) => {
  const { tmp, found } = await sampleRoot(t);
  const put = (n, f) => write(path.join(tmp, `判定者の答え-${n}.json`), { 判定: found.候補.filter((c) => f(c) !== null).map((c) => ({ 番号: c.番号, 答え: f(c), 理由: 'r' })) });
  put(1, () => 'はい');
  put(2, (c) => (c.番号 === 3 ? 'いいえ' : 'はい'));
  assert.equal(runSettle(tmp).code, 6);
  const text = fs.readFileSync(path.join(tmp, '割れた候補の指示文.md'), 'utf8');
  assert.ok(text.includes('- 番号 3: ') && !text.includes('- 番号 2: '));
  put(3, (c) => (c.番号 === 3 ? 'いいえ' : null));
  assert.equal(runSettle(tmp).code, 0);
  assert.deepEqual(read(path.join(tmp, '決まった候補の一覧.json')).対象外.map((x) => x.番号), [3]);
  put(1, () => 'いいえ'); put(2, () => 'いいえ');
  assert.equal(runSettle(tmp).code, 7);
});
test('答えの番号が足りないときは、終了コード 1 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  for (const n of [1, 2]) write(path.join(tmp, `判定者の答え-${n}.json`), { 判定: [{ 番号: 1, 答え: 'はい', 理由: 'r' }] });
  const r = runSettle(tmp);
  assert.equal(r.code, 1);
  assert.match(r.err, /番号 2 の答えが 1 件でない/);
});
