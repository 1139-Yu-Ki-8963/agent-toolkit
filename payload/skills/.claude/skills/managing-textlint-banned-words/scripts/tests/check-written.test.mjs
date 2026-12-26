#!/usr/bin/env node
// 目的: scripts/check-written.mjs が、案と違う中身と、動かない hook を見つけるかを確かめる
// 引数: なし
// 読むもの: scripts/check-written.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { change, ENTRY, makeStage } from './stage.mjs';

const opt = { skip: AJV_SKIP };
function written(dictionary) {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.put('work/linter/ai-words-dict.json', dictionary);
  s.run('make-proposal');
  s.put('work/linter/.textlintrc.json', s.read('tmp/案/.textlintrc.json'));
  s.put('work/.claude/settings.json', s.read('tmp/案/settings.json'));
  return s;
}
test('案と同じ中身で hook が動くと 0、書いた中身が違うと 6', opt, () => {
  const s = written({ entries: [ENTRY] });
  const r = s.run('check-written');
  assert.equal(r.status, 0, r.stderr);
  s.put('work/linter/ai-words-dict.json', { entries: [] });
  assert.equal(s.run('check-written').status, 6);
});
test('hook が動かないと 7', opt, () => {
  const r = written({ entries: [], broken: true }).run('check-written');
  assert.equal(r.status, 7);
  assert.match(r.stderr, /動かない/);
});
