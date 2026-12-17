#!/usr/bin/env node
// 目的: このスキルの scripts/ にある記録の検査(check-sort-record-json.mjs、test-cases.mjs、check-test-cases-json.js)が、automating-e2e-test-execution の同名のファイルと同じ字であることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 3 ファイルと、同じスキルの親のフォルダの automating-e2e-test-execution/scripts/ の同名の 3 ファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mine = path.join(here, '..');
const base = path.join(here, '..', '..', '..', 'automating-e2e-test-execution', 'scripts');
for (const f of ['check-sort-record-json.mjs', 'test-cases.mjs', 'check-test-cases-json.js']) {
  test(`${f} は、automating-e2e-test-execution の同名のファイルと同じ字`, (t) => {
    if (!fs.existsSync(path.join(base, f))) return t.skip('automating-e2e-test-execution が隣にない');
    assert.equal(fs.readFileSync(path.join(mine, f), 'utf8'), fs.readFileSync(path.join(base, f), 'utf8'));
  });
}
