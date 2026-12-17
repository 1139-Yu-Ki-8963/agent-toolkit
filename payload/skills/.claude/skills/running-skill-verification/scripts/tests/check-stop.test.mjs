#!/usr/bin/env node
// 目的: check-stop.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { prepared, setup } from './fixture.mjs';
const p = setup('check-stop');
try {
  prepared(p);
  const check = (value) => {
    p.write('見分けの結果.json', value);
    return p.run('check-stop', path.join(p.tmp, '見分けの結果.json'));
  };
  const table = check({ 種類: '表の質問', 質問: '読む人は', 回答の番号: 1, 根拠: null });
  assert.equal(JSON.parse(table.stdout).次, '4-6');
  assert.equal(check({ 種類: '表の質問', 質問: 'q', 回答の番号: 9, 根拠: null }).status, 1);
  const line = fs.readFileSync(p.plan, 'utf8').split('\n').indexOf('架空のskillを確かめる。') + 1;
  const added = check({ 種類: '表にない質問', 質問: '対象は', 回答: '架空のskillです', 根拠: { 行: line, 引用: '架空のskill' } });
  assert.equal(JSON.parse(added.stdout).次, '4-4', added.stderr);
  assert.equal(JSON.parse(check({ 種類: '質問でない', 質問: '', 回答: '', 根拠: null }).stdout).次, '5-1');
  assert.equal(JSON.parse(check({ 種類: '答えられない質問', 質問: '色は', 回答: '', 根拠: null }).stdout).次, '5-1');
  assert.equal(p.json('回の状況.json').止まりの外れ.length, 1);
  p.write('回の状況.json', { 往復: 10, 止まりの外れ: [] });
  assert.equal(JSON.parse(check({ 種類: '表の質問', 質問: 'q', 回答の番号: 1, 根拠: null }).stdout).次, '5-1', '往復は 10 回まで');
  assert.equal(check({ 種類: '決まらない' }).status, 1);
  console.log('check-stop.test.mjs: すべて合格');
} finally {
  p.remove();
}
