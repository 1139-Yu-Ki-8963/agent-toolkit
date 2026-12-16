#!/usr/bin/env node
// 目的: テストケースの md の中身の指紋を作る。write-results-md.mjs が結果のファイルに書く
// 引数: なし(関数 fingerprint を持つ部品)
// 読むもの: なし
// 書くもの: なし
// designing-black-box-test-cases の write-results-back.js が同じ中身を持つ。結果の 5 列と、書き戻しが書く頭の行を除いた中身から作る。
import crypto from 'node:crypto';

const RESULT_COLS = ['結果(合格、不合格、保留)', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const WRITTEN_LINES = /^- (テスト環境|突き合わせの表):/;

export function fingerprint(text) {
  const cells = (l) => l.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
  const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let drop = null;
  for (const line of lines) {
    if (!line.trim().startsWith('|')) {
      drop = null;
      if (!WRITTEN_LINES.test(line) && line.trim() !== '') out.push(line.trimEnd());
      continue;
    }
    const row = cells(line);
    if (drop === null) drop = row.includes('ID') ? row.map((c, i) => (RESULT_COLS.includes(c) ? i : -1)).filter((i) => i >= 0) : [];
    const kept = row.filter((_, i) => !drop.includes(i));
    out.push(`|${kept.map((c) => (/^:?-+:?$/.test(c) ? '---' : c)).join('|')}|`);
  }
  return crypto.createHash('sha256').update(out.join('\n'), 'utf8').digest('hex').slice(0, 16);
}
