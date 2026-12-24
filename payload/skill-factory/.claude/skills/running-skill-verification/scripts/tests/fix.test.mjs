#!/usr/bin/env node
// 目的: fix.mjs が、直してよいファイルだけを選び、前の文を後の文に置き換えた中身を作るかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIX, setup } from './fixture.mjs';
import { copyProblems, newContents, targetOf } from '../fix.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('fix.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('fix');
  try {
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.throws(() => targetOf({ skills: [{ 名前: 'sample-listing' }], 題材: p.subject }, 'other/SKILL.md'), /対象のskill/);
    assert.equal(targetOf({ skills: [{ 名前: 'sample-listing' }], 題材: p.subject }, 'sample-listing/SKILL.md').rel, 'SKILL.md');
    const contents = newContents({ skills: [{ 名前: 'sample-listing' }], 題材: p.subject }, FIX);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(contents.get('sample-listing/SKILL.md').中身, /item の行/);
    const skill = { 名前: 'sample-listing', 元の置き場: p.origin };
    const state = { 直し: [{ 直し: [{ ファイル: 'sample-listing/SKILL.md', 前の文: '一覧を作る。', 後の文: '一覧を $& の行で作る。' }] }] };
    assert.deepEqual(copyProblems({}, { 直し: [] }, skill, p.copy), [], '直す前は元と一致する');
    assert.equal(copyProblems({}, state, skill, p.copy).length, 1, '当たっていない直しを見つける');
    const file = path.join(p.copy, 'SKILL.md');
    // 後の文の中の「$」を置き換えの記号にしないために、関数で渡す
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('一覧を作る。', () => '一覧を $& の行で作る。'));
    assert.deepEqual(copyProblems({}, state, skill, p.copy), [], '直した箇所だけが違う');
    fs.writeFileSync(path.join(p.copy, 'extra.txt'), 'x');
    assert.deepEqual(copyProblems({}, state, skill, p.copy), [path.join(p.copy, 'extra.txt')], '記録にないファイルを見つける');
  } finally {
    p.remove();
  }
});
