#!/usr/bin/env node
// 目的: このスキルのスクリプトが JSON を書いた直後と読む直前に、共通の確かめのスクリプトの写し(check-shape.mjs と check-links.mjs)で、形とつながりを確かめる部品。つながりの一覧のうち、共通の確かめでは指せない行(値は分類ごとの配列の入れ子なので、「/値/*/内容の番号」の先)と、入れ子の配列(作り[])の部品の内容の番号は、この部品が確かめる
// 引数: なし(部品。実行しない)
// 読むもの: references/ の形のファイルとつながりの一覧、引数で渡した JSON と、基準フォルダの 画面の見た目の現状調査結果.json
// 書くもの: なし
// 終了コード: なし(外れの行の配列を返す)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLinks, run as linksRun } from './check-links.mjs';
import { run as shapeRun } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REFERENCES = path.join(HERE, '..', 'references');
export const INVENTORY_NAME = '画面の見た目の現状調査結果.json';
export const FORMS = {
  inventory: '画面の見た目の現状調査結果.schema.json',
  inventoryLinks: '画面の見た目の現状調査結果.つながり.json',
  selection: '決定の選択.schema.json',
  selectionLinks: '決定の選択.つながり.json',
  record: 'DESIGN.mdの決定の記録.schema.json',
  recordLinks: 'DESIGN.mdの決定の記録.つながり.json',
  approvals: '承認の記録.schema.json',
  conflicts: '食い違い.schema.json',
  values: '規則にする文の値.schema.json',
};
export const referencePath = (name) => path.join(REFERENCES, name);

// 決定の選択と決定の記録のつながりの基準フォルダ(画面の見た目の現状調査結果.json があるフォルダ)を、一時フォルダに書き、読む。決定の候補の中には書かない(絶対パスが版に入り、同じ入力で版が変わるため)。
export const PLACE_NAME = '画面の見た目の現状調査結果の場所.json';
export const writePlace = (tmp, folder) => fs.writeFileSync(path.join(tmp, PLACE_NAME), `${JSON.stringify({ フォルダ: folder }, null, 2)}\n`);
export function readPlace(tmp) {
  try { return JSON.parse(fs.readFileSync(path.join(tmp, PLACE_NAME), 'utf8'))['フォルダ'] ?? null; } catch { return null; }
}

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

// 画面の見た目の現状調査結果.json の、ファイル、行、引用を、プロジェクトのフォルダのファイルと突き合わせる。外れの行の配列を返す。
export function inventoryLinkLines(inventoryFile, project) {
  return linksRun(referencePath(FORMS.inventoryLinks), inventoryFile, project).lines;
}

// 画面の見た目の現状調査結果の、値の内容の番号の全件(分類をまたぐ)と、部品の内容の番号の全件。
function inventoryNumbers(inventory) {
  return {
    values: new Set(Object.values(inventory['値'] ?? {}).flat().map((v) => v['内容の番号'])),
    parts: new Set((inventory['部品'] ?? []).map((p) => p['内容の番号'])),
  };
}

// 決定の選択か決定の記録の、別のファイルの番号を指す欄を、つながりの一覧と画面の見た目の現状調査結果.json に突き合わせる。基準フォルダは、画面の見た目の現状調査結果.json があるフォルダ。外れの行の配列を返す。
export function decisionLinkLines(listName, jsonFile, inventoryDir) {
  let list;
  let data;
  let inventory;
  try {
    list = JSON.parse(fs.readFileSync(referencePath(listName), 'utf8'));
    data = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    inventory = JSON.parse(fs.readFileSync(path.join(inventoryDir, INVENTORY_NAME), 'utf8'));
  } catch (e) {
    return [`/: つながりを確かめるファイルを読めない(${String(e.message).split('\n')[0]})。直し方: ${INVENTORY_NAME} のフォルダと、確かめる JSON を確かめる`];
  }
  const inValues = (link) => String(link['先の欄']).startsWith('/値/*/');
  // 共通の確かめは、配列の要素にだけ「*」を書ける。値は分類ごとの配列の入れ子なので、その行は、ここで確かめる。
  const lines = checkLinks({ つながり: list['つながり'].filter((l) => !inValues(l)) }, data, inventoryDir);
  const numbers = inventoryNumbers(inventory);
  for (const link of list['つながり'].filter(inValues)) {
    (Array.isArray(data[link['配列'].slice(1)]) ? data[link['配列'].slice(1)] : []).forEach((item, i) => {
      if (!numbers.values.has(item?.[link['欄']])) lines.push(`${link['配列']}/${i}/${link['欄']}: 値 ${item?.[link['欄']]} が ${INVENTORY_NAME} のどの分類の値にもない。直し方: 値を ${INVENTORY_NAME} の値の「内容の番号」に直す`);
    });
  }
  // 入れ子の配列(部品の作り)の部品の内容の番号。
  (Array.isArray(data['部品']) ? data['部品'] : []).forEach((d, i) => {
    (Array.isArray(d?.['作り']) ? d['作り'] : []).forEach((b, j) => {
      if (!numbers.parts.has(b?.['部品の内容の番号'])) lines.push(`/部品/${i}/作り/${j}/部品の内容の番号: 値 ${b?.['部品の内容の番号']} が ${INVENTORY_NAME} の部品にない。直し方: 値を ${INVENTORY_NAME} の部品の「内容の番号」に直す`);
    });
  });
  return lines;
}
