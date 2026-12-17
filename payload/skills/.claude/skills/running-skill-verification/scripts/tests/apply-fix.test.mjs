#!/usr/bin/env node
// 目的: apply-fix.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIX, checkFix, failed, setup } from './fixture.mjs';
const p = setup('apply-fix');
try {
  failed(p);
  checkFix(p, FIX);
  p.write('直しの判定-1.json', { 合否: '合う', 理由: 'x' });
  p.write('直しの判定-2.json', { 合否: '合わない', 理由: 'x' });
  assert.equal(p.run('apply-fix', p.tmp).status, 4, '割れたら 4');
  p.write('直しの判定-2.json', { 合否: '合う', 理由: 'x' });
  assert.equal(p.run('apply-fix', p.tmp).status, 0);
  assert.equal(p.run('apply-fix', p.tmp, '--verify').status, 1, '書く前は一致しない');
  for (const item of p.json('書く一覧.json').書く一覧) fs.copyFileSync(item.一時フォルダの中のパス, item.書くパス);
  assert.equal(p.run('apply-fix', p.tmp, '--verify').status, 0);
  assert.equal(p.state().直し.length, 1);
  assert.equal(p.state().回[0].有効, false);
  assert.equal(fs.readFileSync(path.join(p.origin, 'SKILL.md'), 'utf8').includes('item'), false, '元のskillは変わらない');
  p.write('直しの判定-1.json', { 合否: '合わない', 理由: 'x' });
  p.write('直しの判定-2.json', { 合否: '合わない', 理由: 'x' });
  assert.equal(p.run('apply-fix', p.tmp).status, 3);
  console.log('apply-fix.test.mjs: すべて合格');
} finally {
  p.remove();
}
