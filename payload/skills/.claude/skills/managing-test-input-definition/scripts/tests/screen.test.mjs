#!/usr/bin/env node
// 目的: screen.mjs の HTML が、定義の中身で壊れず、外のファイルを読まないかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプトと assets のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefinition } from '../definition.mjs';
import { F } from '../field-names.mjs';
import { renderScreen } from '../screen.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));

test('定義の中の </script> は、画面の script を増やさない', () => {
  const def = createDefinition(voc);
  const count = (d) => renderScreen(d, voc, '入力の定義.json').match(/<\/script>/g).length;
  const before = count(def);
  def[F.mapping]['結合'][0]['備考'] = '</script><img src=x>';
  assert.equal(count(def), before);
  assert.doesNotMatch(renderScreen(def, voc, '入力の定義.json'), /<(link|img|iframe)\b|<script[^>]+src=|@import/);
});
