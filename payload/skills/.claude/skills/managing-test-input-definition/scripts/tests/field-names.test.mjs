#!/usr/bin/env node
// 目的: 欄の名前が、新しく作る定義の欄と同じかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプトと assets のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefinition } from '../definition.mjs';
import { F, SCREEN_NAME } from '../definition.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));

test('新しい定義の欄は、5 つの欄の名前と同じ', () => {
  // 欄の書かれた順は比べないので、名前の順にそろえる
  assert.deepEqual(Object.keys(createDefinition(voc)).sort(), Object.values(F).sort());
  assert.equal(SCREEN_NAME, '入力の定義を確かめる.html');
});
