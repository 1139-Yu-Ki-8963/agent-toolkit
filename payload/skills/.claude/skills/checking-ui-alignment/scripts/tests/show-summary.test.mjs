#!/usr/bin/env node
// 目的: show-summary.mjs のテスト。件数の表示と、「修正まで」の終了コードを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../show-summary.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { summary } from '../show-summary.mjs';
import { writeOutputs } from '../write-outputs.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { read, runScript, sampleRoot, write } from './fixture.mjs';

test('「報告まで」は 0、「修正まで」で選べる指摘があるときは 6 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  writeOutputs(tmp, false);
  const r = runScript('show-summary.mjs', '--tmp', tmp);
  assert.equal(r.code, 0);
  assert.match(r.out, /^\*\*画面の整列のずれ\*\*\n[\s\S]*ずれ 4 件、決めてほしい線 1 件、参考 1 件/);
  assert.match(r.out, /^- 整列のレポート: e2e\/reports\/orders\.整列のレポート\.html$/m);
  assert.match(r.out, /^- 整列の指摘の一覧: e2e\/reports\/orders\.整列の指摘の一覧\.json$/m);
  const file = path.join(tmp, '調べる範囲.json');
  write(file, { ...read(file), 終わり方: '修正まで' });
  assert.equal(runScript('show-summary.mjs', '--tmp', tmp).code, 6);
});
test('測れなかった画面は、件数でなく理由を出す', () => {
  const text = summary({ 画面: [], 調べなかった画面: [{ パス: '/orders', 理由: 'ログインの画面が出た' }] }, '/');
  assert.match(text, /調べていない理由: ログインの画面が出た/);
  assert.doesNotMatch(text, /件数/);
});
