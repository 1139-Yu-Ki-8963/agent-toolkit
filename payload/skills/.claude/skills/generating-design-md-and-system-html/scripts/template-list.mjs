#!/usr/bin/env node
// 目的: 雛形の一覧(assets/雛形の一覧.json。generating-design-decision-record と 1 字も違わない写し)を読み、決定の記録の項目「雛形」の場所と version に当たる雛形の行を引き、その行の雛形のファイルと入れなかった決まりのファイルの、スキルの references/ の下のパスを出す部品
// 引数: なし(ほかのスクリプトが読み込む部品)
// 読むもの: assets/雛形の一覧.json(引数でほかの一覧のパスを渡したときは、そのファイル)
// 書くもの: なし
// 終了コード: なし(部品なので、単独では実行しない)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_LIST = path.join(HERE, '..', 'assets', '雛形の一覧.json');
const KEYS = ['題名', 'ZIP の場所', 'sha256', '雛形のファイル', '入れなかった決まりのファイル'];

// 雛形の一覧を読み、行の配列を返す。行が文字列の項目を欠くときは、Error を投げる。
export function readTemplates(file = TEMPLATE_LIST) {
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).雛形;
  if (!Array.isArray(rows)) throw new Error(`${file} が、配列の項目「雛形」を持たない。`);
  for (const [i, r] of rows.entries()) {
    const lack = KEYS.filter((k) => typeof r?.[k] !== 'string' || r[k] === '');
    if (lack.length) throw new Error(`${file} の雛形の ${i + 1} 行目が、項目「${lack.join('」「')}」を持たない。`);
  }
  return rows;
}

// 決定の記録の項目「雛形」(location と version を持つ組)に、場所と sha256 が同じ雛形の行。ないときは null。
export const templateFor = (template, rows) => (template ? rows.find((r) => r['ZIP の場所'] === template.location && r.sha256 === template.version) ?? null : null);

// 雛形の行のファイルの、スキルの references/ の下のパス。
export const templatePath = (row) => path.join(HERE, '..', 'references', row['雛形のファイル']);
export const templateExcludedPath = (row) => path.join(HERE, '..', 'references', row['入れなかった決まりのファイル']);
