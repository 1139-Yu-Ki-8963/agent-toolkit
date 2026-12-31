#!/usr/bin/env node
// 目的: 決まり/show-recheck.sql のテスト。状態ごとの件数と、残ったずれの番号を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/show-recheck.sql、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fixedMeasure } from '../make-sample.mjs';
import { recheckAll } from '../recheck.mjs';
import { writeOutputs } from '../write-outputs.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { runShowRecheck, sampleRoot } from './fixture.mjs';

test('4 つの状態の件数と、残った番号と、2 つのパスを出す', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project, measured } = await sampleRoot(t);
  writeOutputs(tmp, false);
  const [{ 一覧: file }] = await recheckAll({ tmp, targets: [{ file: path.join(project, 'e2e/reports/orders.整列の指摘の一覧.json'), lines: [] }], open: fixedMeasure(measured) });
  const r = runShowRecheck(tmp);
  assert.equal(r.code, 0);
  assert.match(r.out, /なくなった 3 件、変わらない 1 件、変わった 1 件、新しく出た 1 件$/m);
  assert.match(r.out, /- 2\(変わらない\)/);
  assert.ok(r.out.includes(`- 調べ直しの結果.json: ${path.relative(project, file)}`));
});
test('引数がないときは、終了コード 2 で終わる', () => assert.equal(runShowRecheck().code, 2));
