#!/usr/bin/env node
// 目的: report.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './fixture.mjs';
import { renderReport } from '../report.mjs';
const p = setup('report');
try {
  const html = renderReport({ 段階: [{ キー: 'k', 段階: '1', skill: ['<b>'], 範囲: 'x' }], 条件: [] }, { 回: [], 直し: [], 止めた理由: 'a<b', 残った流す担当: [], 決まりの直しの案: [] }, '');
  assert.match(html, /不合格。止まった段階: 1/);
  assert.ok(html.includes('a&lt;b') && !html.includes('<b>'));
  console.log('report.test.mjs: すべて合格');
} finally {
  p.remove();
}
