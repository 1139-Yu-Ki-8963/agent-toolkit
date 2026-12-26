#!/usr/bin/env node
// 目的: scripts/split-examples.mjs が、例文の形態素と、同じ語の今の項目と、通らなかった項目を出すかを確かめる
// 引数: なし
// 読むもの: scripts/split-examples.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { describe } from '../split-examples.mjs';
import { change, ENTRY, makeStage, REQUEST } from './stage.mjs';

const opt = { skip: AJV_SKIP };
test('変更の番号、形態素、今の項目の番号、前の試験で通らなかった項目を出す', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  s.put('work/linter/ai-words-dict.json', { entries: [{ ...ENTRY, word: '別' }, ENTRY] });
  s.put('tmp/試験の結果.json', { 版: '1', 項目: [{ 語: '別', 使い方: 'x', 合否: '通らない', 例文: [{ 文: '別だ', 期待: '当たる', 実際: '当たらない' }] }] });
  const r = s.run('split-examples');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /変更の番号 1: 概ね/);
  assert.match(r.stdout, /概\/字\/\*\/概\(surface_form\) \| ね/, '形態素の 4 つの値を / で、形態素どうしを | で区切り、条件を書く欄の名前を括弧に入れる');
  assert.match(r.stdout, /今の項目の番号 2: .*概ね/, '同じ語の今の項目の行に、番号と語がある');
  assert.match(r.stdout, /前の試験で通らなかった項目: 別[\s\S]*今の項目の番号 1: /, '通らなかった項目の後ろに、直す今の項目の番号を出す');
});
test('番号と形の一覧に、変更の番号と今の項目の番号を書く', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  s.put('work/linter/ai-words-dict.json', { entries: [ENTRY] });
  s.run('split-examples');
  assert.deepEqual(s.read('tmp/番号と形の一覧.json'), { 版: '1', 変更の番号: [1, 2], 今の項目の番号: [1], 例文の形: [...new Set('概ね正しい。概ね三割だ。')] });
});
test('形が変わる品詞は basic_form、見出しのない語とほかの品詞は surface_form で書かせる', async () => {
  const token = (pos, basic_form) => ({ surface_form: '照らし', pos, pos_detail_1: '自立', basic_form });
  const { text } = await describe({ change: change({ 追加と変更: [REQUEST] }), dictionary: null }, null, async (s) => (s === REQUEST.当てる例文[0] ? [token('動詞', '照らす'), token('動詞', '*')] : [token('名詞', '照らし')]));
  assert.deepEqual(text.match(/basic_form|surface_form/g), ['basic_form', 'surface_form', 'surface_form']);
});
test('kuromojin がないときは 5', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  fs.rmSync(path.join(s.root, 'skill/.tools/node_modules/kuromojin'), { recursive: true });
  const r = s.run('split-examples');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /形態素に分けられない/);
});
