#!/usr/bin/env node
// 目的: count-judges.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collected, judged, prepared, setup } from './fixture.mjs';
const p = setup('count-judges');
try {
  prepared(p);
  collected(p);
  judged(p, ['はい', 'いいえ']);
  assert.equal(p.run('count-judges', p.tmp).status, 3, '割れたら 3');
  judged(p, ['はい', 'いいえ', 'はい']);
  assert.equal(p.run('count-judges', p.tmp).status, 0);
  assert.equal(p.json('判定の結果.json').条件['3'].答え, 'はい');
  p.write('判定-1.json', 'x');
  assert.equal(p.run('count-judges', p.tmp).status, 1);
  console.log('count-judges.test.mjs: すべて合格');
} finally {
  p.remove();
}
