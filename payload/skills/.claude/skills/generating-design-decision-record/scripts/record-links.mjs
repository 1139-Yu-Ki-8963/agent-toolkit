#!/usr/bin/env node
// 目的: DESIGN.mdの決定の記録.json と 決定の選択.json の、ほかのファイルを指す欄(内容の番号と、根拠の引用)を、つながりの一覧の行のとおりに突き合わせる部品。共通の確かめのスクリプト check-links.mjs が読める行はそのスクリプトで、読めない行(入れ子の配列、分類ごとの値、画面の測定の見た目、入れ子の根拠)は、この部品で確かめる
// 引数: なし(部品。実行しない)
// 読むもの: 引数で渡した基準フォルダの 画面の見た目の現状調査結果.json と、プロジェクトのフォルダの、根拠が指すファイル
// 書くもの: なし
// 終了コード: なし(外れの行の配列を返す)
import fs from 'node:fs';
import path from 'node:path';
import { checkLinks } from './check-links.mjs';
import { INVENTORY_NAME } from './inventory-file.mjs';

// 「/部品/*/作り」のような JSON のパスが指す場所を、[場所, 中身] の配列で返す。「*」は、配列の全要素と、組の全項目に当たる(値は、分類をキーとする組の中の配列なので、配列はその要素まで開く)。
function placesOf(node, pointer) {
  return pointer.split('/').slice(1).reduce((list, key) => list.flatMap(([at, x]) => {
    if (x === null || typeof x !== 'object') return [];
    if (key !== '*') return key in x ? [[`${at}/${key}`, x[key]]] : [];
    return Object.entries(x).flatMap(([k, v]) => (Array.isArray(x) || !Array.isArray(v) ? [[`${at}/${k}`, v]] : v.map((y, i) => [`${at}/${k}/${i}`, y])));
  }), [['', node]]);
}
const fieldOf = (item, name) => name.split('/').reduce((x, key) => x?.[key], item);
// 改行や字下げが違うだけの引用を「ない」としないように、空白の連続を 1 つの空白にし、前後を除く
const normSpace = (s) => String(s).replace(/\s+/g, ' ').trim();

// 根拠({ファイル、行、引用})の引用が、プロジェクトのそのファイルのその行にないときに、外れた欄の名前と理由を返す。あるときは null。
function evidenceProblem(project, { ファイル: name, 行: line, 引用: quote }) {
  let lines;
  // Windows の改行のファイルでも、行の末尾に CR を残さない
  try { lines = fs.readFileSync(path.resolve(project, name), 'utf8').split(/\r?\n/); } catch { return ['ファイル', `ファイル ${name} がない`]; }
  if (line > lines.length) return ['行', `${name} は ${lines.length} 行で、${line} 行がない`];
  return normSpace(lines[line - 1]).includes(normSpace(quote)) ? null : ['引用', `${name} の ${line} 行に引用がない`];
}
export const evidenceHolds = (project, evidence) => evidenceProblem(project, evidence) === null;

// 番号の外れの行に書く、番号が指す先の名前。
function where(link, item) {
  if (link['先の欄'].startsWith('/画面の測定/')) return ` 使いみち ${item?.['使いみち']} の見た目の種類に`;
  if (link['先の欄'].startsWith('/値/')) return 'どの分類の値にも';
  return ` ${link['先の欄']} に`;
}

// 決定の選択か決定の記録(data)の、つながりの一覧(list)の行のすべてを突き合わせ、外れの行の配列を返す。inventoryDir は 画面の見た目の現状調査結果.json があるフォルダ、project は根拠のファイルの基準のフォルダ。
export function recordLinkLines(list, data, inventoryDir, project) {
  const inventory = JSON.parse(fs.readFileSync(path.join(inventoryDir, INVENTORY_NAME), 'utf8'));
  // 共通の確かめは、入れ子の配列、分類ごとの値、ないこともある項目、入れ子の根拠を指せないので、その行は、ここで確かめる。
  const isPlain = (l) => l['種類'] === '番号' && !l['配列'].includes('*') && !l['先の欄'].startsWith('/値/*/') && !l['先の欄'].startsWith('/画面の測定/');
  const lines = checkLinks({ つながり: list.filter(isPlain) }, data, inventoryDir);
  for (const link of list.filter((l) => !isPlain(l))) {
    const items = placesOf(data, `${link['配列']}/*`);
    if (link['種類'] === '引用') {
      for (const [at, item] of items) {
        const [name, line, quote] = ['ファイルの欄', '行の欄', '引用の欄'].map((k) => fieldOf(item, link[k]));
        // 出現がない決定の根拠は null なので、指す先を持たない。
        if (quote === undefined) continue;
        const bad = evidenceProblem(project, { ファイル: name, 行: line, 引用: quote });
        if (bad) lines.push(`${at}/${link[`${bad[0]}の欄`]}: ${bad[1]}。直し方: 根拠を、今の画面のファイルの行と引用に直す`);
      }
      continue;
    }
    // 見た目の番号は、同じ使いみちの見た目の種類にあるときだけ、指す先があるとする。
    const isLook = link['先の欄'].startsWith('/画面の測定/');
    const known = new Set(placesOf(inventory, link['先の欄']).map(([, x]) => x));
    const looks = new Map((inventory['画面の測定']?.['画面に出た部品'] ?? []).map((u) => [u['使いみち'], new Set((u['見た目の種類'] ?? []).map((k) => k['内容の番号']))]));
    for (const [at, item] of items) {
      const number = item?.[link['欄']];
      // 決定の選択の null は「使わない」の選びなので、指す先を持たない。
      if (isLook && number === null) continue;
      if (!(isLook ? looks.get(item?.['使いみち'])?.has(number) : known.has(number))) lines.push(`${at}/${link['欄']}: 値 ${number} が ${INVENTORY_NAME} の${where(link, item)}ない。直し方: 値を ${INVENTORY_NAME} の「内容の番号」に直す`);
    }
  }
  return lines;
}
