#!/usr/bin/env node
// 目的: 雛形の一覧(assets/雛形の一覧.json。generating-design-decision-record と 1 字も違わない写し)を読み、決定の記録の項目「雛形」の場所と version に当たる雛形の行を引き、その行の雛形のファイルと入れなかった決まりのファイルの、スキルの references/ の下のパスを出す部品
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

// 雛形の一覧を、読む直前に形のファイルで確かめてから、行の配列を返す。形に合わないときは、Error を投げる。
export function readTemplates(file = TEMPLATE_LIST) {
  const shape = runShape(TEMPLATE_SCHEMA, file);
  if (shape.code !== 0) throw new Error(`${file} が、形のファイルと合わない(${shape.lines.slice(0, 5).join('。')})。`);
  return JSON.parse(fs.readFileSync(file, 'utf8')).雛形;
}

// 決定の記録の項目「雛形」(location と version を持つ組)に、場所と sha256 が同じ雛形の行。ないときは null。
export const templateFor = (template, rows) => (template ? rows.find((r) => r['ZIP の場所'] === template.location && r.sha256 === template.version) ?? null : null);

// 雛形の行のファイルの、スキルの references/ の下のパス。
export const templatePath = (row) => path.join(HERE, '..', 'references', row['雛形のファイル']);
export const templateExcludedPath = (row) => path.join(HERE, '..', 'references', row['入れなかった決まりのファイル']);
