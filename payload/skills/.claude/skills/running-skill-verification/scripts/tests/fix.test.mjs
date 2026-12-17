#!/usr/bin/env node
// 目的: fix.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIX, setup } from './fixture.mjs';
import { newContents, targetOf } from '../fix.mjs';
const p = setup('fix');
try {
  assert.throws(() => targetOf({ skills: [{ 名前: 'sample-listing' }], 題材: p.subject }, 'other/SKILL.md'), /対象のskill/);
  assert.equal(targetOf({ skills: [{ 名前: 'sample-listing' }], 題材: p.subject }, 'sample-listing/SKILL.md').rel, 'SKILL.md');
  const contents = newContents({ skills: [{ 名前: 'sample-listing' }], 題材: p.subject }, FIX);
  assert.match(contents.get('sample-listing/SKILL.md').中身, /item の行/);
  console.log('fix.test.mjs: すべて合格');
} finally {
  p.remove();
}
