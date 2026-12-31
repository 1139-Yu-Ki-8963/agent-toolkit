#!/usr/bin/env node
// 目的: scripts/決まり/read-current.sql が、今の登録の状態と次に行うことを決めるかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/read-current.sql、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { change, ENTRY, makeStage, REQUEST } from './stage.mjs';

const opt = { skip: AJV_SKIP };
test('何もないフォルダで、変更がないときは、案を作る', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  const r = s.current();
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.次に行うこと, '案を作る');
  assert.equal(out.hooksの状態, 'なし');
  assert.equal(out.ないファイル.length, 3);
});
test('追加の語があるときは、語の項目を決める', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  assert.equal(JSON.parse(s.current().stdout).次に行うこと, '語の項目を決める');
});
test('3 つのファイルがそろい、変更がないときは、一覧だけを表示する', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.propose();
  s.put('work/linter/ai-words-dict.json', { entries: [ENTRY] });
  s.put('work/linter/.textlintrc.json', {});
  s.put('work/.claude/settings.json', s.read('tmp/案/settings.json'));
  const out = JSON.parse(s.current().stdout);
  assert.equal(out.次に行うこと, '一覧だけを表示する');
  assert.equal(out.変更のないファイル.length, 3);
});
test('JSON でない settings.json は 5、entries のない辞書は 5、引数の不足は 2、変更の内容がないと 5', opt, () => {
  const s = makeStage();
  assert.equal(s.current().status, 5);
  s.put('tmp/変更の内容.json', change());
  s.put('work/.claude/settings.json', '{');
  const r = s.current();
  assert.equal(r.status, 5);
  assert.match(r.stderr, /理由: .*settings\.json[\s\S]*ユーザーが次にすること: /, '読めないファイルの名前を持つ理由と、次にすることを、この順に出す');
  s.put('work/.claude/settings.json', {});
  s.put('work/linter/ai-words-dict.json', {});
  assert.equal(s.current().status, 5);
  assert.equal(s.call('shared/書き出す', ['決まり/read-current.sql']).status, 2);
});
test('前の回の語の項目と試験の結果を消し、依頼が変わった語だけを見送りから除く', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  s.put('tmp/語の項目.json', '{}');
  s.put('tmp/試験の結果.json', '{}');
  const dropped = (語, 依頼の文字列) => ({ 語, 使い方: 'x', 理由: 'y', 代わり: 'z', 項目の文字列: '{}', 依頼の文字列 });
  s.put('tmp/見送った項目.json', { 版: '1', 見送った項目: [dropped('概ね', '[]'), dropped('別', '[]')] });
  const r = s.current();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.exists('tmp/語の項目.json') || s.exists('tmp/試験の結果.json'), false);
  assert.deepEqual(s.read('tmp/見送った項目.json').見送った項目.map((d) => d.語), ['別']);
});
test('settings.json のパスが依頼にないときは、設定のフォルダの 1 つ上の .claude/settings.json にする', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 設定のフォルダ: 'a/b', 'settings.json のパス': 'ユーザーのチャット入力にない' }));
  assert.match(JSON.parse(s.current().stdout)['settings.json のパス'], /work\/a\/\.claude\/settings\.json$/, '作業フォルダの a/.claude/settings.json で終わる');
});
