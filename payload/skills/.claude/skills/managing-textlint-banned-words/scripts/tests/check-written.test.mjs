#!/usr/bin/env node
// 目的: scripts/決まり/書いたあと.sql と 道具を動かす.mjs が、案と違う中身と、動かない hook を見つけるかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/書いたあと.sql、scripts/道具を動かす.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { change, ENTRY, makeStage } from './stage.mjs';

const opt = { skip: AJV_SKIP };
function written(dictionary) {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.put('work/linter/ai-words-dict.json', dictionary);
  s.propose();
  s.put('work/linter/.textlintrc.json', s.read('tmp/案/.textlintrc.json'));
  s.put('work/.claude/settings.json', s.read('tmp/案/settings.json'));
  return s;
}
test('案と同じ中身で hook が動くと 0、書いた中身が違うと 6', opt, () => {
  const s = written({ entries: [ENTRY] });
  const r = s.run('書いたあと');
  assert.equal(r.status, 0, r.stderr);
  s.put('work/linter/ai-words-dict.json', { entries: [] });
  assert.equal(s.run('書いたあと').status, 6);
});
test('hook が動かないと 7', opt, () => {
  const r = written({ entries: [], broken: true }).run('書いたあと');
  assert.equal(r.status, 7);
  assert.match(r.stderr, /動かない/);
});
