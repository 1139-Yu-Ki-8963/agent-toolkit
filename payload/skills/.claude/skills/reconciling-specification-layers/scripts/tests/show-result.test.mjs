#!/usr/bin/env node
// 目的: show-result.mjs が、見出し「仕様管理票を検査しました」と、書いた 4 つのファイルのパス、要確認の件数、仕様の件数の 7 行を出し、書く前の中身と同じだったファイルのパスの後ろに「(変更なし)」を添え、引数の誤りで終了コード 2 になることを確かめる
// 引数: なし
// 読むもの: ../show-result.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { resultLines } from '../show-result.mjs';
import { runScript } from './pipeline-helper.mjs';

const head = ['**仕様管理票を検査しました**', '- spec.db: 仕様管理/spec.db', '- spec.sql: 仕様管理/spec.sql', '- 仕様管理票.html: 仕様管理/仕様管理票.html', '- 検査の指摘.sarif.json: 仕様管理/検査の指摘.sarif.json'];
const r = runScript('show-result.mjs', ['仕様管理/', '3', '10']);
assert.equal(r.status, 0, r.stderr);
assert.deepEqual(r.stdout.trimEnd().split('\n'), [...head, '- 要確認の件数: 3 件', '- 仕様の件数: 10 件']);
const same = runScript('show-result.mjs', ['仕様管理', '0', '0', '仕様管理/spec.sql', '仕様管理/検査の指摘.sarif.json']);
assert.deepEqual(same.stdout.trimEnd().split('\n'), [head[0], head[1], `${head[2]}(変更なし)`, head[3], `${head[4]}(変更なし)`, '- 要確認の件数: 0 件', '- 仕様の件数: 0 件']);
assert.deepEqual(resultLines('a\\b\\', 2, 5, ['a\\b\\仕様管理票.html']), ['**仕様管理票を検査しました**', '- spec.db: a/b/spec.db', '- spec.sql: a/b/spec.sql', '- 仕様管理票.html: a/b/仕様管理票.html(変更なし)', '- 検査の指摘.sarif.json: a/b/検査の指摘.sarif.json', '- 要確認の件数: 2 件', '- 仕様の件数: 5 件']);
for (const args of [[], ['x'], ['x', '1'], ['x', '-1', '2'], ['x', 'a', '2'], ['x', '1', 'b']]) {
  const bad = runScript('show-result.mjs', args);
  assert.equal(bad.status, 2, args.join(' '));
  assert.ok(bad.stderr.includes('理由: '), bad.stderr);
  assert.ok(bad.stderr.includes('ユーザーが次にすること: '), bad.stderr);
}
console.log('show-result.test.mjs: すべて合格');
