#!/usr/bin/env node
// 目的: このスキルのスクリプトが JSON を書いた直後と読む直前に、共通の確かめのスクリプトの写し(check-shape.mjs と check-links.mjs)で、形とつながりを確かめる部品。決定の選択と決定の記録のつながりは、部品 record-links.mjs で確かめる
// 引数: なし(部品。実行しない)
// 読むもの: references/ の形のファイルとつながりの一覧、引数で渡した JSON と、基準フォルダの 画面の見た目の現状調査結果.json
// 書くもの: writeChecked と writePlace が、引数で渡した一時フォルダの JSON。shapeLinesMigrated が、OS の一時フォルダの下の check-data- で始まるフォルダに、確かめる写しを書き、終わる前に消す
// 終了コード: なし(外れの行の配列を返すか、DataError を投げる)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordLinkLines } from './record-links.mjs';
import { INVENTORY_NAME, inventoryLinks } from './inventory-file.mjs';
import { run as shapeRun } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REFERENCES = path.join(HERE, '..', 'references');
export { INVENTORY_NAME };
export const FORMS = {
  inventory: '画面の見た目の現状調査結果.schema.json',
  inventoryLinks: '画面の見た目の現状調査結果.つながり.json',
  selection: '決定の選択.schema.json',
  selectionLinks: '決定の選択.つながり.json',
  record: 'DESIGN.mdの決定の記録.schema.json',
  recordLinks: 'DESIGN.mdの決定の記録.つながり.json',
  approvals: '承認の記録.schema.json',
  conflicts: '食い違い.schema.json',
  conflictsLinks: '食い違い.つながり.json',
  values: '規則にする文の値.schema.json',
  valuesLinks: '規則にする文の値.つながり.json',
  existing: '既にあるDESIGN.md.schema.json',
  source: 'ルールの文書の出典.schema.json',
  document: 'ルールの文書の読み取り.schema.json',
  classes: '文の振り分け.schema.json',
  carried: '前の例文.schema.json',
  place: '画面の見た目の現状調査結果の場所.schema.json',
  extracted: '決まりの取り出しの結果.schema.json',
  candidates: '決定の候補.schema.json',
};
export const referencePath = (name) => path.join(REFERENCES, name);

// 一時フォルダの JSON を、書いた直後と読む直前に、形のファイルで確かめる。合わないときと、Ajv を読めないときは、外れの行を持つ DataError を投げる。
export class DataError extends Error {}
function checked(file, formName) {
  const lines = shapeLines(formName, file);
  if (lines.length > 0) throw new DataError(`${path.basename(file)} が、形のファイルと合わない(${lines.slice(0, 5).join('。')})`);
}
export function writeChecked(file, formName, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  checked(file, formName);
}
export function readChecked(file, formName) {
  if (!fs.existsSync(file)) throw new DataError(`${path.basename(file)} がない`);
  checked(file, formName);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 決定の選択と決定の記録のつながりの基準フォルダ(画面の見た目の現状調査結果.json があるフォルダ)を、一時フォルダに書き、読む。決定の候補の中には書かない(絶対パスが版に入り、同じ入力で版が変わるため)。
export const PLACE_NAME = '画面の見た目の現状調査結果の場所.json';
export const writePlace = (tmp, folder) => writeChecked(path.join(tmp, PLACE_NAME), FORMS.place, { フォルダ: folder });
// 読めないときは、つながりの確かめを飛ばさずに、DataError を投げる。
export const readPlace = (tmp) => readChecked(path.join(tmp, PLACE_NAME), FORMS.place)['フォルダ'];

// JSON のファイルを、形のファイルで確かめる。外れの行(場所と直し方)の配列を返す。
export function shapeLines(formName, file) {
  return shapeRun(referencePath(formName), file).lines;
}

// 前の版の JSON(前の決定の記録、前の決定の選択)を、形のファイルで確かめる。欄の名前を migrate(read-decisions.mjs の migrateRecord か migrateSelection)で読み替えた写しを一時フォルダに書いて確かめ、確かめたあとに消す。読めない JSON は、そのまま形のファイルで確かめる。
export function shapeLinesMigrated(formName, file, migrate) {
  let data;
  try { data = migrate(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return shapeLines(formName, file); }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-data-'));
  try {
    const copy = path.join(tmp, path.basename(file));
    fs.writeFileSync(copy, JSON.stringify(data));
    return shapeLines(formName, copy);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 画面の見た目の現状調査結果.json の引用の一覧の、ファイル、行、引用を、プロジェクトのフォルダのファイルと突き合わせる。外れの行の配列を返す。
export function inventoryLinkLines(inventoryFile, project) {
  return inventoryLinks(inventoryFile, project).lines;
}

// 一時フォルダの JSON の、ルールの文書の文の番号を指す欄を、つながりの一覧の先のファイルに突き合わせる。先のファイルの名前の「<番号>」は、欄の値が「<ルールの文書の番号>:<文の番号>」のときはその前の数、整数のときは引数の number で埋める。共通の確かめは、埋める前の名前と、配列の値を読めないので、ここで確かめる。外れの行の配列を返す。
export function sentenceLinkLines(listName, data, tmp, number) {
  const numbersIn = (name, key) => {
    const file = path.join(tmp, name);
    if (!fs.existsSync(file)) return null;
    const [list, , field] = key.split('/').slice(1);
    return new Set(JSON.parse(fs.readFileSync(file, 'utf8'))[list].map((x) => x[field]));
  };
  const lines = [];
  for (const link of JSON.parse(fs.readFileSync(referencePath(listName), 'utf8'))['つながり']) {
    data[link['配列'].slice(1)].forEach((item, i) => {
      for (const value of [item[link['欄']]].flat()) {
        const [doc, n] = typeof value === 'string' ? value.split(':').map(Number) : [number, value];
        const name = link['先のファイル'].replace('<番号>', String(doc));
        const known = numbersIn(name, link['先の欄']);
        if (!known?.has(n)) lines.push(`${link['配列']}/${i}/${link['欄']}: 値 ${value} の指す番号 ${n} が ${name} に${known ? 'ない' : 'ない(ファイルがない)'}。直し方: 値を ${name} の文の「番号」に直す`);
      }
    });
  }
  return lines;
}

// 決定の選択か決定の記録の、別のファイルを指す欄を、つながりの一覧のすべての行で突き合わせる。基準フォルダは、画面の見た目の現状調査結果.json があるフォルダ。根拠の引用は、project のフォルダのファイルと比べる。外れの行の配列を返す。
export function decisionLinkLines(listName, jsonFile, inventoryDir, project) {
  try {
    const list = JSON.parse(fs.readFileSync(referencePath(listName), 'utf8'))['つながり'];
    return recordLinkLines(list, JSON.parse(fs.readFileSync(jsonFile, 'utf8')), inventoryDir, project);
  } catch (e) {
    return [`/: つながりを確かめるファイルを読めない(${String(e.message).split('\n')[0]})。直し方: ${INVENTORY_NAME} のフォルダと、確かめる JSON を確かめる`];
  }
}
