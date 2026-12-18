#!/usr/bin/env node
// 目的: 画面の見た目の現状調査結果.json の部品、部品のまとまり、値に、中身から作る番号(欄 内容の番号。作り方 inventoryContent/v1)を付ける部品。collect-inventory.mjs と add-components.mjs と check-inventory.mjs が読み込む。作り方は references/画面の見た目の現状調査結果の番号とつながりの決まり.md の章「内容の番号の作り方」と同じにする
// 引数: "<画面の見た目の現状調査結果.json のパス>"(標準出力に、内容の番号を付け直した JSON を出す)
// 読むもの: 引数のファイル
// 書くもの: なし
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const VERSION = 'inventoryContent/v1';

// 材料の文字列は、NFC に正規化し、前後の空白を除く。
const norm = (s) => String(s).normalize('NFC').trim();
// 番号は、材料の UTF-8 の SHA-256(16 進数、小文字)の先頭 16 桁に、接頭辞を付けた文字列。
const make = (prefix, material) => prefix + crypto.createHash('sha256').update(material, 'utf8').digest('hex').slice(0, 16);

// 部品の内容の番号。材料は、タグ、種類の属性(null は空)、クラス(重複を除き、昇順に半角空白でつなぐ)を、改行でつないだ文字列。
export function partId({ タグ, 種類の属性, クラス }) {
  const classes = [...new Set((クラス ?? []).map(norm))].sort().join(' ');
  return make('p-', [norm(タグ), 種類の属性 === null || 種類の属性 === undefined ? '' : norm(種類の属性), classes].join('\n'));
}

// 部品のまとまりの内容の番号。材料は、変種の部品の内容の番号を、昇順に改行でつないだ文字列。
export const groupId = (memberIds) => make('g-', [...memberIds].sort().join('\n'));

// 値の内容の番号。材料は、分類と値を改行でつないだ文字列。
export const valueId = (category, value) => make('v-', `${norm(category)}\n${norm(value)}`);

// 欄 id の次に欄 内容の番号を置いた要素にする。もとの要素が内容の番号を持つときは、置き換える。
const withId = (item, id) => {
  const { id: keep, 内容の番号: _old, ...rest } = item;
  return { id: keep, 内容の番号: id, ...rest };
};

// 画面の見た目の現状調査結果の inv の、部品、部品のまとまり、値に内容の番号を付け、調べた範囲に作り方の版を付ける。何度呼んでも同じ結果になる。
export function addContentIds(inv) {
  const range = {};
  for (const [k, v] of Object.entries(inv.調べた範囲)) {
    if (k === '内容の番号の作り方') continue;
    range[k] = v;
    if (k === '開始日時') range.内容の番号の作り方 = VERSION;
  }
  if (!('内容の番号の作り方' in range)) range.内容の番号の作り方 = VERSION;
  inv.調べた範囲 = range;
  const byId = new Map();
  inv.部品 = inv.部品.map((p) => {
    const q = withId(p, partId(p));
    byId.set(q.id, q.内容の番号);
    return q;
  });
  for (const c of Object.keys(inv.値)) inv.値[c] = inv.値[c].map((e) => withId(e, valueId(c, e.値)));
  inv.部品のまとまり = inv.部品のまとまり.map((g) => withId(g, groupId(g.変種.map((x) => byId.get(x)))));
  return inv;
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) {
    process.stderr.write('理由: content-id.mjs の引数が 1 つでない。\nユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/content-id.mjs" "<画面の見た目の現状調査結果.json のパス>" の形で、もう一度実行する。\n');
    return 2;
  }
  try {
    process.stdout.write(JSON.stringify(addContentIds(JSON.parse(fs.readFileSync(argv[0], 'utf8'))), null, 2) + '\n');
    return 0;
  } catch (e) {
    process.stderr.write(`理由: ${argv[0]} を読めない(${String(e.message).split('\n')[0]})。\nユーザーが次にすること: パスと中身を確かめてから、もう一度実行する。\n`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
