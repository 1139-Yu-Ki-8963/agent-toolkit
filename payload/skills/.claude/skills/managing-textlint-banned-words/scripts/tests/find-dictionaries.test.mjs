#!/usr/bin/env node
// 目的: scripts/決まり/まとめ.sql/find-dictionaries.sql が、辞書の件数で設定のフォルダの値と候補を決めるかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/まとめ.sql/find-dictionaries.sql、../共通/scripts/shared/書き出す.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeStage } from './stage.mjs';

// リンクを通ったパスで実行しても動くかを見るため、stage の link の下の共有を呼ぶ
const call = (s, args) => spawnSync(process.execPath, [path.join(s.root, 'link', 'managing-textlint-banned-words', 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/find-dictionaries.sql', ...args], { cwd: path.join(s.root, 'work'), encoding: 'utf8' });
const find = (s) => JSON.parse(call(s, [`作業フォルダ:=${path.join(s.root, 'work')}`]).stdout);
test('0 件のときは聞き取りに回し、新しいフォルダを候補にする', () => {
  const out = find(makeStage());
  assert.equal(out.設定のフォルダ, 'ユーザーのチャット入力にない');
  assert.deepEqual(out.候補のフォルダの一覧.map((c) => c.フォルダ), ['linter']);
});
test('1 件のときは採り、2 件のときは名前の順の先頭を推奨にする。.git の下と node_modules の下は数えない', () => {
  const s = makeStage();
  s.put('work/node_modules/x/ai-words-dict.json', {});
  s.put('work/.git/ai-words-dict.json', {});
  s.put('work/b/c/ai-words-dict.json', {});
  assert.equal(find(s).設定のフォルダ, 'b/c');
  s.put('work/a/ai-words-dict.json', {});
  const out = find(s);
  assert.equal(out.設定のフォルダ, 'ユーザーのチャット入力にない');
  assert.deepEqual(out.候補のフォルダの一覧.map((c) => [c.フォルダ, c.推奨]), [['a', true], ['b/c', false]]);
});
test('引数がないときは 2、フォルダがないときは 5', () => {
  const s = makeStage();
  assert.equal(call(s, []).status, 2);
  assert.equal(call(s, [`作業フォルダ:=${path.join(s.root, 'none')}`]).status, 5);
});
