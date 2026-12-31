#!/usr/bin/env node
// 目的: 形のファイルが閉じた形で、assets の JSON と合い、言葉の一覧の名前と同じ選択肢を持つかと、道具がないときの理由の行を確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト、assets の JSON、references の形のファイル、.tools/node_modules の Ajv
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { checkSchemaShape } from '../../../共通/scripts/shared/確かめる.mjs';
import { FIXES, HOW, createDefinition } from '../definition.mjs';
import { reasonLines, shapeErrors } from '../definition.mjs';

const json = (p) => JSON.parse(fs.readFileSync(スキル.part(fileURLToPath(new URL(`../../${p}`, import.meta.url))), 'utf8'));
const voc = json('assets/言葉の一覧.json');

test('6 つの形のファイルは閉じていて、入力の定義の決まり方は、画面の選択肢と同じ', () => {
  for (const name of ['入力の定義', '直し', '言葉の一覧', '表示の名前', 'シナリオに要る情報の項目', 'テストの決めごと']) assert.deepEqual(checkSchemaShape(json(`references/${name}.schema.json`)), [], name);
  assert.deepEqual(json('references/入力の定義.schema.json').properties['パスの中の値'].items.properties['決まり方'].enum, HOW);
});

test('assets の JSON と、新しく作る定義と、すべての種類の直しが形に合い、欠けた直しと足した欄は外れる', { skip: AJV_SKIP }, () => {
  assert.deepEqual(shapeErrors(voc, '言葉の一覧'), []);
  assert.deepEqual(shapeErrors(json('assets/表示の名前.json'), '表示の名前'), []);
  assert.deepEqual(shapeErrors(createDefinition(voc), '入力の定義'), []);
  const value = { '工程': '結合', '情報': '状態の値', '種類': '業務の資料', '決まり方': 'チャットで渡す', 'パス': 'a.md', 'フォルダ': 'a', '値': '{a}', '決めごと': 'シナリオの区分', '欄': 'チャットで渡す情報', '場所': '/資料のフォルダ/画面設計' };
  for (const [i, kind] of FIXES.entries()) {
    const fix = { ...Object.fromEntries(json('references/直し.schema.json').items.oneOf[i].required.map((k) => [k, value[k]])), '直し': kind };
    assert.deepEqual(shapeErrors([fix], '直し'), [], kind);
    assert.notEqual(shapeErrors([{ ...fix, '余分': 'x' }], '直し').length, 0, kind);
  }
  assert.deepEqual(shapeErrors([{ '直し': '備考を書く', '工程': '結合', '情報': '状態の値', '備考': '' }], '直し'), [], '空の備考は、備考を消す直し');
  assert.equal(shapeErrors({ ...createDefinition(voc), 'メモ': 1 }, '入力の定義')[0].kind, 'additionalProperties');
});

test('理由の行は、道具がないときの 1 行を 2 行に分ける', () => {
  assert.equal(reasonLines(new Error('理由: 道具がない。ユーザーが次にすること: 入れる'), 'x'), '理由: 道具がない\nユーザーが次にすること: 入れる');
  assert.equal(reasonLines(new Error('読めない'), '確かめる'), '理由: 読めない\nユーザーが次にすること: 確かめる');
});
