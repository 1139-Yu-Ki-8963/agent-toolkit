#!/usr/bin/env node
// 目的: build-candidates.mjs のテスト。同じずれのまとめ方、上限、指紋を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../build-candidates.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { MAX_CANDIDATES, buildCandidates, fingerprint } from '../build-candidates.mjs';
import { SAMPLE } from '../make-sample.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { read, runScript, sampleRoot, write } from './fixture.mjs';

const measured = () => read(path.join(SAMPLE, '計測の結果.json'));
test('仕込んだ 4 件のずれを、2 つの幅で 1 件にまとめ、px の大きい順に並べる', () => {
  const r = buildCandidates(measured());
  assert.deepEqual(r.候補.map((c) => [c.番号, c.項目?.文字 ?? null, c.px, c.幅ごと.length]), [[1, 'メニュー', 28, 2], [2, '56', 6, 2], [3, '新しい受注', 5, 2], [4, '顧客', 3, 2], [5, null, null, 2]]);
  assert.equal(r.参考.length, 1);
  assert.match(r.確かめていない[0].内容, /並べ替えのメニュー/);
});
test('同じ計測から 3 回作った一覧は、同じになる', () => {
  const [a, b, c] = [1, 2, 3].map(() => JSON.stringify(buildCandidates(measured())));
  assert.ok(a === b && b === c);
});
test('上限を超えた候補は、件数を確かめていない状態に出す', () => {
  const m = measured();
  const one = m.画面[0].測った状態[0].候補[0];
  m.画面[0].測った状態 = [{ ...m.画面[0].測った状態[0], 候補: Array.from({ length: MAX_CANDIDATES + 2 }, (_, i) => ({ ...one, 項目: { ...one.項目, セレクタ: `li-${i}` } })) }];
  const r = buildCandidates(m);
  assert.equal(r.候補.length, MAX_CANDIDATES);
  assert.match(r.確かめていない.at(-1).内容, /小さい 2 件/);
});
test('指紋は、px と幅によらず、場所だけで決まる', () => {
  const place = { 画面のパス: '/a', 開いた部品: null, 容器: { セレクタ: 'ul' }, 組: '行の始まり', 項目: { セレクタ: 'li' } };
  assert.equal(fingerprint({ ...place, px: 1 }), fingerprint({ ...place, px: 9 }));
  assert.notEqual(fingerprint(place), fingerprint({ ...place, 組: '2 列目' }));
});
test('候補が 0 件のときは、終了コード 6 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  const m = measured();
  for (const s of m.画面[0].測った状態) s.候補 = [];
  write(path.join(tmp, '計測の結果.json'), m);
  assert.equal(runScript('build-candidates.mjs', '--tmp', tmp).code, 6);
});
