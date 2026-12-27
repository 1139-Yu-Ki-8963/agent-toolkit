#!/usr/bin/env node
// 目的: settle-judgement.mjs のテスト。多数の決め方と、3 人目へ回す条件を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../settle-judgement.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { majority, settle } from '../settle-judgement.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { read, runScript, sampleRoot, write } from './fixture.mjs';

const v = (...a) => a.map((答え) => ({ 答え }));
test('2 件そろった答えを選び、そろわないときは null とする', () => {
  assert.equal(majority(v('はい', 'はい')), 'はい');
  assert.equal(majority(v('はい', 'いいえ')), null);
  assert.equal(majority(v('はい', 'いいえ', 'いいえ')), 'いいえ');
  assert.equal(majority(v('はい', 'いいえ', '決まらない')), null);
});
test('3 人の答えが割れた候補と「決まらない」が多数の候補は、人が決める件にする', () => {
  const c = [1, 2].map((番号) => ({ 番号, 指紋: 'x' }));
  const m = (a, b) => new Map([[1, { 答え: a, 理由: 'r' }], [2, { 答え: b, 理由: 'r' }]]);
  assert.deepEqual(settle(c, m('はい', '決まらない'), m('いいえ', '決まらない'), new Map([[1, { 答え: '決まらない', 理由: 'r' }]])).out.人が決める件, [1, 2]);
});
test('割れたら終了コード 6 で指示文を書き、3 人目の答えで決まる。全員が「いいえ」なら 7', { skip: AJV_SKIP }, async (t) => {
  const { tmp, found } = await sampleRoot(t);
  const put = (n, f) => write(path.join(tmp, `判定者の答え-${n}.json`), { 判定: found.候補.filter((c) => f(c) !== null).map((c) => ({ 番号: c.番号, 答え: f(c), 理由: 'r' })) });
  put(1, () => 'はい');
  put(2, (c) => (c.番号 === 3 ? 'いいえ' : 'はい'));
  assert.equal(runScript('settle-judgement.mjs', '--tmp', tmp).code, 6);
  const text = fs.readFileSync(path.join(tmp, '割れた候補の指示文.md'), 'utf8');
  assert.ok(text.includes('- 番号 3: ') && !text.includes('- 番号 2: '));
  put(3, (c) => (c.番号 === 3 ? 'いいえ' : null));
  assert.equal(runScript('settle-judgement.mjs', '--tmp', tmp).code, 0);
  assert.deepEqual(read(path.join(tmp, '決まった候補の一覧.json')).対象外.map((x) => x.番号), [3]);
  put(1, () => 'いいえ'); put(2, () => 'いいえ');
  assert.equal(runScript('settle-judgement.mjs', '--tmp', tmp).code, 7);
});
test('答えの番号が足りないときは、終了コード 1 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  for (const n of [1, 2]) write(path.join(tmp, `判定者の答え-${n}.json`), { 判定: [{ 番号: 1, 答え: 'はい', 理由: 'r' }] });
  const r = runScript('settle-judgement.mjs', '--tmp', tmp);
  assert.equal(r.code, 1);
  assert.match(r.err, /番号 2 の答えが 1 件でない/);
});
