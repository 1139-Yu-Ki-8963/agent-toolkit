#!/usr/bin/env node
// 目的: measure-screens.mjs のテスト。利用者の順、測れない画面、OS の拒みの扱いを、偽の計測で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../measure-screens.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { measureAll } from '../measure-screens.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { runScript, sampleRoot } from './fixture.mjs';

const entry = { 開く部品: [], 見出し: [], 入れ子: [], 上部の帯: [], DESIGNの線: [] };
const scope = { e2eのフォルダ: '/e2e', 画面の一覧: [{ id: 'S1', パス: '/orders', 名前: 'orders' }], 利用者の一覧: ['soko', 'jimu'] };
const form = { 画面: [{ id: 'S1', ...entry }] };
const state = (見出し) => ({ パス: '/orders', 見出し, 本文: 見出し, パスワード欄: false });
const run = (open, more = {}) => measureAll({ scope, form, bare: 'しない', tmp: '/t', open, ...more });

test('最初に開けた利用者の計測を使う', async () => {
  const r = await run(async ({ job }) => ({ 開けた: true, 理由: null, 状態: state(job.利用者 === 'jimu' ? '受注' : '権限がありません'), 測った状態: [], 開けなかった部品: [] }));
  assert.equal(r.画面[0].利用者, 'jimu');
});
test('ログインの画面が出たときは、ずれの件数を持たず、理由を持つ', async () => {
  const r = await run(async () => ({ 開けた: false, 状態: { パス: '/login', 見出し: 'ログイン', 本文: '', パスワード欄: true } }));
  assert.equal(r.画面[0].開けた, false);
  assert.match(r.画面[0].理由, /soko: ログインの画面.*jimu: ログインの画面/);
});
test('OS が拒んだときは、続きを開かずに返す', async () => {
  let n = 0;
  assert.deepEqual(await run(async () => { n += 1; return { 止められた: 'EPERM' }; }), { denied: 'EPERM' });
  assert.equal(n, 1);
});
test('時間の上限を超えたら、残りを開かずに理由を書く', async () => {
  const times = [0, 600000];
  const r = await run(async () => assert.fail('開かない'), { now: () => times.shift() ?? 600000 });
  assert.match(r.画面[0].理由, /時間の上限/);
});
test('OS の拒みは終了コード 5、1 つも測れないときは 8 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project } = await sampleRoot(t);
  const e2e = path.join(project, 'e2e', 'lib', 'run-e2e.mjs');
  fs.writeFileSync(e2e, "console.error('listen EPERM: operation not permitted'); process.exit(1);");
  assert.equal(runScript('measure-screens.mjs', '--tmp', tmp).code, 5);
  fs.writeFileSync(e2e, 'process.exit(1);');
  assert.equal(runScript('measure-screens.mjs', '--tmp', tmp).code, 8);
});
