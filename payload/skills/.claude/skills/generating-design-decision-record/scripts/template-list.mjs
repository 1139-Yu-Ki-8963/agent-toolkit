#!/usr/bin/env node
// 目的: 雛形の一覧(assets/雛形の一覧.json。generating-design-md-and-system-html と 1 字も違わない写し)を読み、雛形の行の形を確かめ、ZIP の名前とトップの URL の形を正規表現にする部品
// 引数: なし(ほかのスクリプトが読み込む部品)
// 読むもの: assets/雛形の一覧.json(引数でほかの一覧のパスを渡したときは、そのファイル)、references/雛形の一覧.schema.json
// 書くもの: なし
// 終了コード: なし(部品なので、単独では実行しない)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runShape } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_LIST = path.join(HERE, '..', 'assets', '雛形の一覧.json');
const TEMPLATE_SCHEMA = path.join(HERE, '..', 'references', '雛形の一覧.schema.json');

// 雛形の一覧を、読む直前に形のファイルで確かめてから、行の配列を返す。形に合わないときと、ZIP の名前が ZIP の名前の形に合わないときは、Error を投げる。
export function readTemplates(file = TEMPLATE_LIST) {
  const shape = runShape(TEMPLATE_SCHEMA, file);
  if (shape.code !== 0) throw new Error(`${file} が、形のファイルと合わない(${shape.lines.slice(0, 5).join('。')})。`);
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).雛形;
  for (const [i, r] of rows.entries()) if (!zipRe(r, true).test(r['ZIP の名前'])) throw new Error(`${file} の雛形の ${i + 1} 行目の ZIP の名前が、ZIP の名前の形に合わない。`);
  return rows;
}

// ZIP の名前の形の正規表現。anchored のときは名前の全体に、そうでないときはページの中の名前に当てる。
export const zipRe = (row, anchored = false) => new RegExp(anchored ? `^(?:${row['ZIP の名前の形']})$` : row['ZIP の名前の形'], anchored ? '' : 'g');
// ZIP を展開したフォルダの名前の形(ZIP の名前の形の末尾の \.zip を除いたもの)。
export const folderRe = (row) => new RegExp(`^(?:${row['ZIP の名前の形'].slice(0, -'\\.zip'.length)})$`);
export const topRe = (row) => new RegExp(row['トップの URL の形']);
