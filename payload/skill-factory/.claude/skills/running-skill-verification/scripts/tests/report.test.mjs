#!/usr/bin/env node
// 目的: report.mjs が、結論と止めた理由を HTML に入れ、読んだ文の記号をタグにしないかを確かめる
// 引数: なし
// 読むもの: ../../assets/ の、report.mjs が読む型と JS
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './fixture.mjs';
import { renderReport } from '../report.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('report.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('report');
  try {
    const html = renderReport({ 段階: [{ キー: 'k', 段階: '1', skill: ['<b>'], 範囲: 'x' }], 条件: [] }, { 回: [], 直し: [], 止めた理由: 'a<b', 残った流す担当: [], 決まりの直しの案: [] }, '', {});
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(html, /不合格。止まった段階: 1/);
    const copies = renderReport({ 段階: [{ キー: 'k', 段階: '1', skill: ['b'], 範囲: 'x' }], 条件: [] }, { 回: [], 直し: [], 止めた理由: null, 残った流す担当: [], 決まりの直しの案: [], 直したコピーの確かめ: { 外れ: [{ パス: '/a.md', 確かめ: 'リンク先のファイルがない: b.md' }], 禁止語の確かめ: '飛ばした' } }, '', {});
    assert.ok(copies.includes('外れ 1 件') && copies.includes('/a.md(リンク先のファイルがない: b.md)') && copies.includes('調べていない'), '写しの外れの件数とパスを出す');
    assert.ok(html.includes('a&lt;b') && !html.includes('<b>'));
  } finally {
    p.remove();
  }
});
