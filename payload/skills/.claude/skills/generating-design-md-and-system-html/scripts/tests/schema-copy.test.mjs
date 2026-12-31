#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果を読み書きする 4 つのスキルが持つ写し(形のファイル、つながりの一覧、読み書きと番号と設定の JSON を読む部品とそのテスト、値の使いみちの表、設定の JSON と形のファイル、報告の HTML を書くスクリプト)が、1 字も違わないことを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、その比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: このスキルと、同じ親のフォルダの下にある reporting-repository-design-inventory、generating-design-decision-record、generating-design-md-and-system-html、reporting-measured-screen-appearance の assets/、scripts/、references/ のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', '..');
const PARENT = path.dirname(fs.realpathSync(SKILL));
const MINE = path.basename(fs.realpathSync(SKILL));
const INVENTORY = ['references/画面の見た目の現状調査結果.schema.json', 'references/画面の見た目の現状調査結果.つながり.json', 'scripts/tests/inventory-file.test.mjs', 'scripts/tests/content-id.test.mjs', 'scripts/tests/read-asset.test.mjs'];
const USAGE_TABLE = ['../共通/scripts/usage-table.mjs', 'scripts/tests/usage-table.test.mjs', 'assets/値の使いみちの表.json', 'references/値の使いみちの表.schema.json'];
const PAIRS = [
  ['reporting-repository-design-inventory', 'generating-design-decision-record', [...INVENTORY, ...USAGE_TABLE]],
  ['reporting-repository-design-inventory', 'generating-design-md-and-system-html', [...INVENTORY, ...['標準のタグの名前', '画面のファイルの書き方'].flatMap((n) => [`assets/${n}.json`, `references/${n}.schema.json`])]],
  ['reporting-repository-design-inventory', 'reporting-measured-screen-appearance', [...INVENTORY, ...USAGE_TABLE, '../共通/scripts/build-report.mjs', '../共通/scripts/classify-values.mjs', 'scripts/tests/classify-values.test.mjs']]
];

// このスキルを含む組の、相手のスキルのフォルダにあるファイルと、このスキルのファイルが、同じバイトの列であること。
for (const [a, b, files] of PAIRS) {
  if (MINE !== a && MINE !== b) continue;
  const other = MINE === a ? b : a;
  for (const rel of files) {
    const theirs = スキル.part(path.join(PARENT, other, rel));
    test(`${rel} は、${other} の写しと同じ`, { skip: !fs.existsSync(theirs) && `${other} のフォルダがない` }, () => {
      assert.ok(fs.readFileSync(スキル.part(path.join(SKILL, rel))).equals(fs.readFileSync(theirs)));
    });
  }
}
