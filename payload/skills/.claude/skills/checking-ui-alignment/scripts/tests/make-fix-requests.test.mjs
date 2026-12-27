#!/usr/bin/env node
// 目的: make-fix-requests.mjs のテスト。答えの文の分け方と、3 つの終わり方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../make-fix-requests.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { requestsOf } from '../make-fix-requests.mjs';
import { writeOutputs } from '../write-outputs.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { read, runScript, sampleRoot } from './fixture.mjs';

const [A, B] = ['/p/e2e/reports/a.json', '/p/e2e/reports/b.json'];
test('画面ごとの文に分け、続きの行を、その画面の依頼に入れる', () => {
  const got = requestsOf('e2e/reports/a.json の指摘を直して。\n一覧の版: 12\n1 を直して。\n\ne2e/reports/b.json の指摘を直して。\n2 を直して。', [A, B], '/p');
  assert.deepEqual(got.map((x) => [x.番号, x.一覧, x.文.split('\n').at(-1)]), [[1, A, '1 を直して。'], [2, B, '2 を直して。']]);
});
test('番号だけの答えは、画面が 1 つのときだけ、その一覧への依頼にする', () => {
  assert.equal(requestsOf('1 を直して', [A], '/p')[0].文, `${A} の指摘を直して。\n1 を直して`);
  assert.deepEqual(requestsOf('1 を直して', [A, B], '/p'), []);
  assert.deepEqual(requestsOf('x.json の指摘を直して。\n1 を直して', [A], '/p'), []);
});
test('直さずに終える答えは、句点があっても null にする', () => {
  for (const x of ['直さない', '直さない。\n', 'あとで']) assert.equal(requestsOf(x, [A], '/p'), null);
});
test('終了コードは、書いたら 0、直さないなら 6、どの画面か決まらないなら 8', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  writeOutputs(tmp, false);
  const run = (text) => { fs.writeFileSync(path.join(tmp, '直すずれの答え.txt'), text); return runScript('make-fix-requests.mjs', '--tmp', tmp); };
  assert.equal(run('直さない').code, 6);
  assert.equal(run('ほか.json の指摘を直して。').code, 8);
  const ok = run('e2e/reports/orders.整列の指摘の一覧.json の指摘を直して。\n1 を直して。');
  assert.deepEqual([ok.code, ok.out], [0, '1\n']);
  assert.equal(read(path.join(tmp, '直しの依頼.json')).依頼.length, 1);
});
