#!/usr/bin/env node
// 目的: next-run.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, readPlan, setup } from './fixture.mjs';
const p = setup('next-run');
try {
  readPlan(p);
  assert.equal(p.run('next-run', p.tmp).status, 0);
  assert.equal(p.json('回.json').番号, 1);
  const runs = (n) => Array.from({ length: n }, (_, i) => ({ 番号: i + 1, キー: p.json('回.json').キー, 有効: true, 結果: { 条件: { 1: 'はい', 2: 'はい', 3: 'はい' }, 止まりの外れ: [] } }));
  const save = (state) => put(path.join(p.verification, '状態.json'), JSON.stringify({ 直し: [], 止めた理由: null, 残った流す担当: [], 決まりの直しの案: [], ...state }));
  save({ 回: runs(1) });
  assert.equal(p.run('next-run', p.tmp).status, 3, '全段階が合格なら 3');
  const broken = runs(4).map((r) => ({ ...r, 有効: false }));
  save({ 回: broken });
  assert.equal(p.run('next-run', p.tmp).status, 3, '流す回数の上限で 3');
  assert.match(p.state().止めた理由, /上限 4/);
  assert.equal(p.run('next-run', p.root).status, 2);
  console.log('next-run.test.mjs: すべて合格');
} finally {
  p.remove();
}
