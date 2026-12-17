#!/usr/bin/env node
// 目的: add-answer.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { prepared, setup } from './fixture.mjs';
const p = setup('add-answer');
try {
  prepared(p);
  p.write('見分けの結果.json', { 種類: '表にない質問', 質問: '対象は | どれ', 回答: '一覧です' });
  assert.equal(p.run('add-answer', p.tmp).status, 0);
  assert.equal(p.run('add-answer', p.tmp, '--verify').status, 1, '書く前は一致しない');
  const [item] = p.json('書く一覧.json').書く一覧;
  fs.copyFileSync(item.一時フォルダの中のパス, item.書くパス);
  assert.equal(p.run('add-answer', p.tmp, '--verify').status, 0);
  assert.equal(p.json('計画.json').段階[0].回答.length, 2);
  assert.equal(p.json('回答の一覧.json').length, 2);
  assert.match(fs.readFileSync(p.plan, 'utf8'), /章 11 の段階 1 の回答の表/);
  assert.equal(p.run('add-answer').status, 2);
  console.log('add-answer.test.mjs: すべて合格');
} finally {
  p.remove();
}
