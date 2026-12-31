#!/usr/bin/env node
// 目的: 部品の作り(タグ、種類の属性、クラス)から、作りの名前を作る。2 つのスキルの read-decisions.mjs が呼ぶ
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
// 2 つ以上の step が使う理由: 引数の違い
export function buildName({ tag, attr, classes }) {
  return `${String(tag).toLowerCase()}${attr === null || attr === undefined || attr === '' ? '' : `[type=${attr}]`}${(classes ?? []).map((c) => `.${c}`).join('')}`;
}
