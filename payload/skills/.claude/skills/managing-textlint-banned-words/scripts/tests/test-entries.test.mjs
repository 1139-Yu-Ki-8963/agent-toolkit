#!/usr/bin/env node
// 目的: scripts/決まり/試験する.sql と 道具を動かす.mjs が、例文の期待と実際を比べ、回をまたいで次に行うことを決めるかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/試験する.sql、scripts/道具を動かす.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { ENTRY, change, makeStage } from './stage.mjs';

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
  const r = s.run('試験する');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).次に行うこと, '書く前の確認へ進む');
  assert.equal(s.read('tmp/試験の結果.json').項目[0].合否, '通った');
});
test('通らないと項目を直し、2 回続くと聞く', opt, () => {
  const s = stage({ entries: [BAD] });
  const first = JSON.parse(s.run('試験する').stdout);
  assert.equal(first.次に行うこと, '項目を直す');
  assert.match(first.残っている問題, /当たった当てない例文は「概ね三割だ。」/);
  assert.equal(JSON.parse(s.run('試験する').stdout).次に行うこと, '進展がないので聞く');
});
test('項目が 0 件のときは、textlint を実行せずに通る', opt, () => {
  assert.equal(JSON.parse(stage({ entries: [], broken: true }).run('試験する').stdout).次に行うこと, '書く前の確認へ進む');
});
test('textlint が検査できないときは 5、案がないときは 5', opt, () => {
  const r = stage({ entries: [ENTRY], broken: true }).run('試験する');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /設定を読めない/);
  assert.equal(makeStage().run('試験する').status, 5);
});
test('textlint か Ajv 一式がないときは、入れてよいかを聞く step へ進む 8', opt, () => {
  const s = stage({ entries: [ENTRY] });
  fs.rmSync(path.join(s.root, 'skill/.tools/node_modules/textlint'), { recursive: true });
  const r = s.run('試験する');
  assert.equal(r.status, 8, r.stderr);
  assert.match(r.stderr, /1 回だけ聞き、入れて/);
  const a = makeStage();
  a.put('tmp/変更の内容.json', change());
  const kept = process.env.SKILL_DATA_CHECK_TOOLS;
  process.env.SKILL_DATA_CHECK_TOOLS = path.join(a.root, 'ない');
  const noAjv = a.current();
  if (kept === undefined) delete process.env.SKILL_DATA_CHECK_TOOLS; else process.env.SKILL_DATA_CHECK_TOOLS = kept;
  assert.equal(noAjv.status, 8, noAjv.stderr);
  assert.match(noAjv.stderr, /Ajv 一式を読めない[\s\S]*1 回だけ聞き、入れて/);
});
test('違う語だけが残り、数が減ったときは、項目を直す', opt, () => {
  const before = (...rows) => ({ 版: '1', 項目: rows.map(([語, ...文]) => ({ 語, 使い方: 'x', 合否: '通らない', 例文: 文.map((s) => ({ 文: s, 期待: '当たる', 実際: '当たらない' })) })) });
  // 今の回は、語が 丙 で例文が BAD の例文の 1 件だけが通らない
  const next = (previous) => {
    const s = stage({ entries: [{ ...BAD, word: '丙' }] });
    s.put('tmp/試験の結果.json', previous);
    return JSON.parse(s.run('試験する').stdout).次に行うこと;
  };
  assert.equal(next(before(['甲', 'a'], ['乙', 'a'])), '項目を直す');
  assert.equal(next(before(['丙', 'a'], ['乙', 'a'])), '項目を直す', '語が同じでも、例文が違えば、違う項目');
  assert.equal(next(before(['丙', ...BAD.flagged, ...BAD.allowed], ['乙', 'a'])), '進展がないので聞く', '語と例文が同じ項目が残る');
  assert.equal(next(before(['甲', 'a'])), '進展がないので聞く');
});
