#!/usr/bin/env node
// 目的: alignment-list.mjs のテスト。ずれの向きの文、線の案、一覧の読み方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../alignment-list.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { describe, plansOf, readList, resultOf, weightOf } from '../alignment-list.mjs';
import { writeOutputs } from '../write-outputs.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { sampleRoot, write } from './fixture.mjs';

const w = (位置, px, more = {}) => ({ 幅: 1440, 位置, 線: 16, 今の位置: 16 + px, px, 根拠: '半分を超える項目が乗る線', 合う数: 4, 項目の数: 5, 候補の線: [], 写真: null, ...more });
const about = { セレクタ: 'li', タグ: 'li', クラス: ['a'], 文字: '' };
const cand = (幅ごと, more = {}) => ({ 指紋: 'a'.repeat(64), 種類: 'ずれ', px: 幅ごと[0].px, 開いた部品: null, 容器: about, 項目: about, 組: '帯', 幅ごと, ...more });

test('右端と下端では、px が増える向きを、内側の語で書く', () => {
  assert.match(describe(cand([w('左端', 3)])), /右へ 3px/);
  assert.match(describe(cand([w('右端', 6)])), /左へ 6px/);
  assert.match(describe(cand([w('下端', -2)])), /下へ 2px/);
});
test('重さは、4px 以上を「見て分かる」、割れた判定と線の案を「決める」とする', () => {
  assert.equal(weightOf(cand([w('左端', 4)])), '見て分かる');
  assert.equal(weightOf(cand([w('左端', -3)])), '気になる');
  assert.equal(weightOf(cand([w('左端', 9)]), true), '決める');
});
test('線の案は、幅ごとの位置を 1 つの案に並べる', () => {
  const lines = [{ px: 8, 項目の数: 2 }, { px: 16, 項目の数: 2 }];
  const c = cand([w('左端', null, { 候補の線: lines }), w('左端', null, { 幅: 390, 候補の線: lines })], { 種類: '決めてほしい線', 項目: null, px: null });
  assert.deepEqual(plansOf(c), ['幅 1440px は左端 8px、幅 390px は左端 8px', '幅 1440px は左端 16px、幅 390px は左端 16px']);
});
test('直す場所のない指摘は、画面の中の場所だけを持つ', () => {
  const r = resultOf(1, cand([w('左端', 3)]), null);
  assert.equal(r.locations[0].physicalLocation, undefined);
  assert.equal(r.properties.直せない理由, null);
});
test('書いた一覧を読むと、プロジェクトと e2e/ の場所に戻る。ほかの JSON では止まる', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project } = await sampleRoot(t);
  writeOutputs(tmp, false);
  const got = readList(path.join(project, 'e2e/reports/orders.整列の指摘の一覧.json'));
  assert.deepEqual([got.project, got.e2e, got.design], [project, path.join(project, 'e2e'), null]);
  const bad = path.join(tmp, 'x.json');
  write(bad, { version: '2.1.0' });
  assert.throws(() => readList(bad), /形に合わない/);
});
