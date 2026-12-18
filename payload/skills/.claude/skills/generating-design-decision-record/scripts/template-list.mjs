#!/usr/bin/env node
// 目的: 雛形の一覧(assets/雛形の一覧.json。generating-design-md-and-system-html と 1 字も違わない写し)を読み、雛形の行の形を確かめ、ZIP の名前とトップの URL の形を正規表現にする部品
// 引数: なし(ほかのスクリプトが読み込む部品)
// 読むもの: assets/雛形の一覧.json(引数でほかの一覧のパスを渡したときは、そのファイル)
// 書くもの: なし
// 終了コード: なし(部品なので、単独では実行しない)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEMPLATE_LIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', '雛形の一覧.json');
const KEYS = ['題名', 'ZIP の名前の形', 'ZIP の名前', 'ZIP の場所', 'sha256', 'トップの URL の形', 'リソースの URL'];

// 雛形の一覧を読み、行の配列を返す。行が文字列の項目を欠くとき、ZIP の名前の形が \.zip で終わらないとき、ZIP の名前が ZIP の名前の形に合わないときは、Error を投げる。
export function readTemplates(file = TEMPLATE_LIST) {
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).雛形;
  if (!Array.isArray(rows)) throw new Error(`${file} が、配列の項目「雛形」を持たない。`);
  for (const [i, r] of rows.entries()) {
    const lack = KEYS.filter((k) => typeof r?.[k] !== 'string' || r[k] === '');
    if (lack.length) throw new Error(`${file} の雛形の ${i + 1} 行目が、項目「${lack.join('」「')}」を持たない。`);
    if (!r['ZIP の名前の形'].endsWith('\\.zip')) throw new Error(`${file} の雛形の ${i + 1} 行目の ZIP の名前の形が、\\.zip で終わらない。`);
    if (!zipRe(r, true).test(r['ZIP の名前'])) throw new Error(`${file} の雛形の ${i + 1} 行目の ZIP の名前が、ZIP の名前の形に合わない。`);
  }
  return rows;
}

// ZIP の名前の形の正規表現。anchored のときは名前の全体に、そうでないときはページの中の名前に当てる。
export const zipRe = (row, anchored = false) => new RegExp(anchored ? `^(?:${row['ZIP の名前の形']})$` : row['ZIP の名前の形'], anchored ? '' : 'g');
// ZIP を展開したフォルダの名前の形(ZIP の名前の形の末尾の \.zip を除いたもの)。
export const folderRe = (row) => new RegExp(`^(?:${row['ZIP の名前の形'].slice(0, -'\\.zip'.length)})$`);
export const topRe = (row) => new RegExp(row['トップの URL の形']);
