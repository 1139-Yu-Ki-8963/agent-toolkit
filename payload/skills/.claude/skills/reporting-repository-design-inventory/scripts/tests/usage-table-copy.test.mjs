#!/usr/bin/env node
// 目的: 値の使いみちの表(assets/値の使いみちの表.json)と usage-table.mjs が、調べるスキルと決めるスキルで、1 字も違わない写しであることと、画面の見た目の現状調査結果の形のファイルとつながりの一覧と番号の決まりの写し(4 つのスキル)が同じ中身であることを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、その比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: このスキルと、同じ親のフォルダの下にある reporting-repository-design-inventory、generating-design-decision-record、generating-design-md-and-system-html、reporting-measured-screen-appearance の assets/、scripts/、references/ のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.join(HERE, '..', '..');
const PARENT = path.dirname(fs.realpathSync(SKILL));
const MINE = path.basename(fs.realpathSync(SKILL));
const PAIRS = [
  ['reporting-repository-design-inventory', 'generating-design-decision-record', ['scripts/usage-table.mjs', 'assets/値の使いみちの表.json']],
  ['reporting-repository-design-inventory', 'generating-design-decision-record', ['references/画面の見た目の現状調査結果.schema.json', 'references/画面の見た目の現状調査結果.つながり.json', 'references/画面の見た目の現状調査結果の番号とつながりの決まり.md']],
  ['reporting-repository-design-inventory', 'generating-design-md-and-system-html', ['references/画面の見た目の現状調査結果.schema.json', 'references/画面の見た目の現状調査結果.つながり.json', 'references/画面の見た目の現状調査結果の番号とつながりの決まり.md']],
  ['reporting-repository-design-inventory', 'reporting-measured-screen-appearance', ['references/画面の見た目の現状調査結果.schema.json', 'references/画面の見た目の現状調査結果.つながり.json', 'references/画面の見た目の現状調査結果の番号とつながりの決まり.md']],
];

// このスキルを含む組の、相手のスキルのフォルダにあるファイルと、このスキルのファイルが、同じバイトの列であること。
for (const [a, b, files] of PAIRS) {
  if (MINE !== a && MINE !== b) continue;
  const other = MINE === a ? b : a;
  for (const rel of files) {
    const theirs = path.join(PARENT, other, rel);
    test(`${rel} は、${other} の写しと同じ`, { skip: !fs.existsSync(theirs) && `${other} のフォルダがない` }, () => {
      assert.ok(fs.readFileSync(path.join(SKILL, rel)).equals(fs.readFileSync(theirs)));
    });
  }
}
