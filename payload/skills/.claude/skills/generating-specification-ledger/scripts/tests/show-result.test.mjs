#!/usr/bin/env node
// 目的: show-result.mjs が、見出し「仕様管理票を作りました」と、書いたファイル 3 つのパス、要確認の件数、仕様の件数の 6 行を出し、引数の誤りで終了コード 2 になることを確かめる
// 引数: なし
// 読むもの: ../show-result.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { resultLines } from '../show-result.mjs';
import { runScript } from './pipeline-helper.mjs';

const r = runScript('show-result.mjs', ['仕様管理/', '3', '10']);
assert.equal(r.status, 0, r.stderr);
assert.deepEqual(r.stdout.trimEnd().split('\n'), ['**仕様管理票を作りました**', '- spec.db: 仕様管理/spec.db', '- spec.sql: 仕様管理/spec.sql', '- 仕様管理票.html: 仕様管理/仕様管理票.html', '- 要確認の件数: 3 件', '- 仕様の件数: 10 件']);
assert.deepEqual(resultLines('a\\b\\', 0, 0), ['**仕様管理票を作りました**', '- spec.db: a/b/spec.db', '- spec.sql: a/b/spec.sql', '- 仕様管理票.html: a/b/仕様管理票.html', '- 要確認の件数: 0 件', '- 仕様の件数: 0 件']);
for (const args of [[], ['x'], ['x', '1'], ['x', '-1', '2'], ['x', 'a', '2'], ['x', '1', '2', '3'], ['x', '1', '2', 'y/other.txt']]) {
  const bad = runScript('show-result.mjs', args);
  assert.equal(bad.status, 2, args.join(' '));
  assert.match(bad.stderr, /理由: /);
  assert.match(bad.stderr, /ユーザーが次にすること: /);
}
const same = runScript('show-result.mjs', ['仕様管理/', '3', '10', '仕様管理/spec.sql']);
assert.equal(same.status, 0, same.stderr);
assert.ok(same.stdout.includes('- spec.sql: 仕様管理/spec.sql(変更なし)'));
assert.ok(same.stdout.includes('- spec.db: 仕様管理/spec.db\n'));
console.log('show-result.test.mjs: すべて合格');
