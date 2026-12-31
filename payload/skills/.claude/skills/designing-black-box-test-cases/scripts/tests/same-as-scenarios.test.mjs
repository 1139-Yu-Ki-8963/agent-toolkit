#!/usr/bin/env node
// 目的: このスキルの ../共通/references/シナリオの JSON の形.md、../共通/references/シナリオの JSON の形.schema.json、../共通/assets/テストの決めごと.json などが、designing-business-flow-test-scenarios の同じ名前のファイルと 1 字も違わないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 2 つ上の references と assets と scripts のファイルと、隣のフォルダの designing-business-flow-test-scenarios の同じ名前のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const mine = path.join(here, '..', '..');
const other = path.join(mine, '..', 'designing-business-flow-test-scenarios');
// 隣のフォルダに写しの元があるときだけ比べるのは、スキルを 1 つだけ入れた環境でもテストを動かすため。
for (const rel of ['references/シナリオの JSON の形.md', 'references/シナリオの JSON の形.schema.json', 'references/シナリオの JSON の形.つながり.json', 'assets/テストの決めごと.json']) {
  test(`${rel} は、designing-business-flow-test-scenarios の ${rel} と 1 字も違わない`, { skip: !fs.existsSync(スキル.part(path.join(other, rel))) && '隣のフォルダに designing-business-flow-test-scenarios がない' }, () => {
    assert.ok(fs.existsSync(スキル.part(path.join(mine, rel))), `${rel} がない。designing-business-flow-test-scenarios のファイルを、このスキルに写す`);
    assert.ok(fs.readFileSync(スキル.part(path.join(mine, rel))).equals(fs.readFileSync(スキル.part(path.join(other, rel)))), `${rel} の中身が違う。designing-business-flow-test-scenarios のファイルを、このスキルに写し直す`);
  });
}
