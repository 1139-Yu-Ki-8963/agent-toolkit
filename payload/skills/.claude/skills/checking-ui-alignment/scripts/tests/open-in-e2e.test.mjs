#!/usr/bin/env node
// 目的: open-in-e2e.mjs のテスト。画面の見分け方、利用者の順、一時のテストの後始末を、偽の run-e2e.mjs で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../measure-screens.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { listUsers, measureScreen, missingFiles, wrongScreen } from '../measure-screens.mjs';
import { SAMPLE } from '../make-sample.mjs';
import { tempDir } from './fixture.mjs';

const state = (パス, 見出し = '受注', 本文 = '受注の一覧', パスワード欄 = false) => ({ パス, 見出し, 本文, パスワード欄 });
const fake = (t, body) => { const e2e = path.join(tempDir(t), 'e2e'); fs.cpSync(path.join(SAMPLE, 'project', 'e2e'), e2e, { recursive: true }); fs.writeFileSync(path.join(e2e, 'lib', 'run-e2e.mjs'), body); return e2e; };
const job = { 画面: '/orders', 利用者: 'jimu', 幅の一覧: [1440], 記入: {}, 前の線: null, 写真の頭: 'S1' };

test('頼まれた画面、ログインの画面、別の画面、権限の誤りの画面を見分ける', () => {
  assert.equal(wrongScreen('/orders', state('/orders/')), null);
  assert.equal(wrongScreen('/orders', state('/ja/orders')), null);
  assert.match(wrongScreen('/orders', state('/login', 'ログイン', '', true)), /ログインの画面/);
  assert.match(wrongScreen('/orders', state('/home')), /別の画面/);
  assert.match(wrongScreen('/orders', state('/orders', '権限がありません')), /権限の誤り/);
});
test('利用者は、権限のグループごとの最初の 1 人を返し、all では全員を返す', async () => {
  const e2e = path.join(SAMPLE, 'project', 'e2e');
  assert.deepEqual(await listUsers(e2e), ['jimu', 'soko']);
  assert.deepEqual(await listUsers(e2e, { all: true }), ['jimu', 'jimu2', 'soko']);
});
test('e2e/ にないファイルの名前を返す', (t) => {
  const dir = tempDir(t);
  assert.deepEqual(missingFiles(dir), ['e2e.config.ts', 'lib/run-e2e.mjs', 'lib/users.mjs']);
});
test('一時のテストの結果を返し、書いたファイルを消す', async (t) => {
  const e2e = fake(t, "import fs from 'node:fs'; const job = JSON.parse(fs.readFileSync(process.env.UI_ALIGNMENT_JOB, 'utf8')); fs.writeFileSync(job.書く先, JSON.stringify({ 開けた: fs.existsSync(process.argv[3]), 利用者: job.利用者 }));");
  const tmp = tempDir(t);
  assert.deepEqual(await measureScreen({ e2e, tmp, job }), { 開けた: true, 利用者: 'jimu' });
  assert.equal(fs.existsSync(path.join(e2e, 'cases')), false);
  assert.deepEqual(fs.readdirSync(tmp), ['写真']);
});
test('OS が拒んだときは 止められた を、ほかの失敗では、出力の中身を含まない理由を返す', async (t) => {
  const tmp = tempDir(t);
  const denied = await measureScreen({ e2e: fake(t, "console.error('listen EPERM: operation not permitted 127.0.0.1'); process.exit(1);"), tmp, job });
  assert.match(denied.止められた, /EPERM/);
  const failed = await measureScreen({ e2e: fake(t, "console.error('id=secret-user'); process.exit(3);"), tmp, job });
  assert.equal(failed.開けた, false);
  assert.match(failed.理由, /終了コード 3/);
  assert.doesNotMatch(failed.理由, /secret-user/);
});
test('時間の上限を超えたら止める', async (t) => {
  const r = await measureScreen({ e2e: fake(t, 'setInterval(() => {}, 1000);'), tmp: tempDir(t), job, timeoutMs: 300 });
  assert.match(r.理由, /時間の上限/);
});
