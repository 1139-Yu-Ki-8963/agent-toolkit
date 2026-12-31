#!/usr/bin/env node
// 目的: decide-inputs.mjs のテスト。調べる範囲の決め方と、止まる条件を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../decide-inputs.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { decide } from '../decide-inputs.mjs';
import { SAMPLE } from '../make-sample.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { runScript, tempDir } from './fixture.mjs';

const project = path.join(SAMPLE, 'project');
test('10 画面を超えた分を、調べない画面にする。同じ名前になる画面には番号を付ける', async () => {
  const s = await decide({ project, screens: ['/a/b', '/a-b', '/a/b', ...Array.from({ length: 10 }, (_, i) => `/p${i}`)] });
  assert.equal(s.画面の一覧.length, 10);
  assert.deepEqual(s.画面の一覧.slice(0, 2).map((x) => x.名前), ['a-b', 'a-b-2']);
  assert.deepEqual(s.調べない画面, ['/p8', '/p9']);
  assert.deepEqual(s.利用者の一覧, ['jimu', 'soko']);
});
test('いない利用者、/ で始まらないパス、知らない終わり方で止まる', async () => {
  await assert.rejects(decide({ project, screens: ['/a'], user: 'nobody' }), /いない/);
  await assert.rejects(decide({ project, screens: ['a'] }), /始まらない/);
  await assert.rejects(decide({ project, screens: ['/a'], end: '途中まで' }), /終わり方/);
});
test('e2e/ のファイルがないときは、何も書かずに終了コード 2 で、用意するスキルを案内する', (t) => {
  const tmp = tempDir(t);
  const r = runScript('decide-inputs.mjs', '--tmp', tmp, '--project', tempDir(t), '--screen', '/orders');
  assert.equal(r.code, 2);
  assert.match(r.err, /ユーザーが次にすること: setting-up-e2e-test-harness/);
  assert.deepEqual(fs.readdirSync(tmp), []);
});
test('調べる範囲を書いて、終了コード 0 で終わる', { skip: AJV_SKIP }, (t) => {
  const tmp = tempDir(t);
  assert.equal(runScript('decide-inputs.mjs', '--tmp', tmp, '--project', project, '--screen', '/').code, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, '調べる範囲.json'))).画面の一覧[0].名前, 'top');
});
