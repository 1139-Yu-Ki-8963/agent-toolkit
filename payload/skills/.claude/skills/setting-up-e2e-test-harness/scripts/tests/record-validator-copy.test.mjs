#!/usr/bin/env node
// 目的: このスキルの scripts/ にある記録の検査(test-cases.mjs と shared/ の まとめ.sql/テストケース.sql、まとめ.sql/記録.sql、まとめ.sql/仕分け.sql)が、automating-e2e-test-execution の同名のファイルと同じ字であることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 4 ファイルと、同じスキルの親のフォルダの automating-e2e-test-execution/scripts/ の同名の 4 ファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import スキル from '../../../共通/scripts/スキル.js';
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mine = path.join(here, '..');
const base = path.join(here, '..', '..', '..', 'automating-e2e-test-execution', 'scripts');
// スキルの前の置き場にないファイルは、共通/ にまとまった物を読む。飛ばすのは、相手のスキルがないときだけ
const at = (scripts, f) => (スキル.exists(path.join(scripts, f)) ? path.join(scripts, f) : path.join(here, '..', '..', '..', '共通', 'scripts', f));
for (const f of ['shared/まとめ.sql/テストケース.sql', 'shared/まとめ.sql/記録.sql', 'shared/まとめ.sql/仕分け.sql']) {
  test(`${f} は、automating-e2e-test-execution の同名のファイルと同じ字`, (t) => {
    if (!スキル.exists(path.join(base, '..'))) return t.skip('automating-e2e-test-execution が隣にない');
    assert.equal(スキル.read(at(mine, f), 'utf8'), スキル.read(at(base, f), 'utf8'));
  });
}
