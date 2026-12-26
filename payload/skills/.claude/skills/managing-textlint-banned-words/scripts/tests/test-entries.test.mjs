#!/usr/bin/env node
// 目的: scripts/test-entries.mjs が、例文の期待と実際を比べ、回をまたいで次に行うことを決めるかを確かめる
// 引数: なし
// 読むもの: scripts/test-entries.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { decideNext } from '../test-entries.mjs';
import { ENTRY, makeStage } from './stage.mjs';

const opt = { skip: AJV_SKIP };
const BAD = { ...ENTRY, tokens: [{ surface_form: '概ね' }] };
function stage(dictionary) {
  const s = makeStage();
  s.put('tmp/案/ai-words-dict.json', dictionary);
  s.put('tmp/案/.textlintrc.json', {});
  return s;
}
test('すべて通ると、書く前の確認へ進む', opt, () => {
  const s = stage({ entries: [ENTRY] });
  const r = s.run('test-entries');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).次に行うこと, '書く前の確認へ進む');
  assert.equal(s.read('tmp/試験の結果.json').項目[0].合否, '通った');
});
test('通らないと項目を直し、2 回続くと聞く', opt, () => {
  const s = stage({ entries: [BAD] });
  const first = JSON.parse(s.run('test-entries').stdout);
  assert.equal(first.次に行うこと, '項目を直す');
  assert.match(first.残っている問題, /当たった当てない例文は「概ね三割だ。」/);
  assert.equal(JSON.parse(s.run('test-entries').stdout).次に行うこと, '進展がないので聞く');
});
test('項目が 0 件のときは、textlint を実行せずに通る', opt, () => {
  assert.equal(JSON.parse(stage({ entries: [], broken: true }).run('test-entries').stdout).次に行うこと, '書く前の確認へ進む');
});
test('textlint が検査できないときは 5、案がないときは 5', opt, () => {
  const r = stage({ entries: [ENTRY], broken: true }).run('test-entries');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /設定を読めない/);
  assert.equal(makeStage().run('test-entries').status, 5);
});
test('違う語だけが残り、数が減ったときは、項目を直す', () => {
  const item = (語, 文 = 'a') => ({ 語, 合否: '通らない', 例文: [{ 文 }] });
  assert.equal(decideNext([item('丙')], { 項目: [item('甲'), item('乙')] }), '項目を直す');
  assert.equal(decideNext([item('甲', 'b')], { 項目: [item('甲'), item('乙')] }), '項目を直す');
  assert.equal(decideNext([item('丙')], { 項目: [item('甲')] }), '進展がないので聞く');
});
