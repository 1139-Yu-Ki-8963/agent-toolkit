#!/usr/bin/env node
// 目的: run.mjs の画面の HTML が、定義の中身で壊れず、外のファイルを読まないかを確かめる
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
import { F } from '../definition.mjs';
import { renderScreen } from '../run.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));
const samples = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')))['チャットに入力する文の例'];

test('定義の中の </script> は、画面の script を増やさない', () => {
  const def = createDefinition(voc);
  // 閉じタグの数が、画面が持つ script の数と同じかを数える
  const count = (d) => renderScreen(d, voc, samples, '入力の定義.json').match(/<\/script>/g).length;
  const before = count(def);
  def[F.mapping]['結合'][0]['備考'] = '</script><img src=x>';
  assert.equal(count(def), before);
  // 外のファイルを読む書き方が、1 つも HTML に入っていないかを見る
  assert.doesNotMatch(renderScreen(def, voc, samples, '入力の定義.json'), /<(link|img|iframe)\b|<script[^>]+src=|@import/);
});

test('チャットに入力する文の例は、表示の名前.json だけが持ち、全件が画面に入る', () => {
  assert.ok(samples.length > 0);
  const html = renderScreen(createDefinition(voc), voc, samples, '入力の定義.json');
  for (const s of samples) {
    assert.ok(html.includes(JSON.stringify(s)), s);
    assert.ok(!JSON.stringify(voc).includes(s), s);
  }
});
