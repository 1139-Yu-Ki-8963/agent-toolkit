#!/usr/bin/env node
// 目的: number-preparation-items.mjs が、準備情報の項目に識別と番号を補い、前に振った番号を保つかを確かめる
// 引数: なし
// 読むもの: 1 つ上のフォルダの number-preparation-items.mjs
// 書くもの: なし
// 終了コード: 0 は全件合格、1 は 1 件以上失敗
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { numberItems } from '../../../共通/scripts/number-preparation-items.mjs';

const KEY = 'プロジェクトが持つ部品';
const base = () => ({ [KEY]: [{ file: 'lib/users.mjs' }, { file: 'lib/fixtures.ts' }], categories: { 環境: { shape: { shape: { value: 'x' } }, facts: [{ id: 'node', name: 'node' }] }, データ: { requiredData: [{ id: 'node', name: '別の置き場' }] } } });

test('2 つの欄がない前の形に、識別と番号を補う', () => {
  const r = numberItems(base());
  assert.deepEqual(r[KEY].map((x) => x.番号), ['B001', 'B002']);
  assert.equal(r.categories.環境.facts[0].番号, 'J001');
  assert.equal(r.categories.データ.requiredData[0].番号, 'J002');
  assert.notEqual(r.categories.環境.facts[0].識別, r.categories.データ.requiredData[0].識別);
  assert.match(r[KEY][0].識別, /^[0-9a-f]{12}$/u); // 識別が 12 字の 16 進の形かを確かめるため
});
test('元の値を変えない。2 回目も同じ値になる', () => {
  const b = base(); const r = numberItems(b);
  assert.equal(b[KEY][0].識別, undefined);
  assert.deepEqual(numberItems(r), r);
});
test('並びが変わり、項目が増えても、今あるファイルの番号を引き継ぐ', () => {
  const now = numberItems(base());
  const next = base(); next[KEY] = [{ file: 'screens/a/adapter.ts' }, { file: 'lib/fixtures.ts' }, { file: 'lib/users.mjs' }];
  assert.deepEqual(numberItems(next, now)[KEY].map((x) => x.番号), ['B003', 'B002', 'B001']);
});
test('同じ番号を 2 つの項目が持つときは、後の項目に新しい番号を振る', () => {
  const b = base(); b[KEY][0].番号 = 'B001'; b[KEY][1].番号 = 'B001';
  assert.deepEqual(numberItems(b)[KEY].map((x) => x.番号), ['B001', 'B002']);
});
test('2 本のスキルが交互に書いても、どちらが書いた項目の識別と番号も変わらない', () => {
  // 1 本目が準備情報の全体を書き、2 本目が画面のアダプタの件を追加し、1 本目が番号のない下書きから全体を書き直す
  const first = numberItems(base());
  const added = structuredClone(first); added[KEY].push({ file: 'screens/a/adapter.ts' });
  const second = numberItems(added, first);
  const draft = base(); draft[KEY].push({ file: 'screens/a/adapter.ts' });
  const third = numberItems(draft, second);
  assert.deepEqual(third, second);
  // 2 本目が自分の件を番号のない値に置き換えても、同じ番号に戻る
  const again = structuredClone(third); again[KEY][2] = { file: 'screens/a/adapter.ts' };
  assert.deepEqual(numberItems(again, third), third);
});
