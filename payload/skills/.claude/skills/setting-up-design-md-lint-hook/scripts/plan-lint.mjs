#!/usr/bin/env node
// 目的: detect-project-kinds.mjs の結果と、このスクリプトが持つ lint の対応表から、入れる lint のツールとパッケージと版を決め、対応表にない種類を対応外に出す。規則の仕分けの結果があるときは、写す規則がない htmlhint を入れない
// 引数: "<detect-project-kinds.mjs の結果の JSON のファイル>" ["<規則の仕分けの結果の JSON のファイル>"]
// 読むもの: 引数の JSON のファイル、references/検出結果.schema.json、references/規則の仕分け結果.schema.json、references/lintの計画.schema.json
// 書くもの: なし(標準出力に 1 行の JSON。引数の誤りは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
// 終了コード: 0 は決めた。1 は入力の JSON の形の違い。2 は引数の誤り。3 は lint を入れられる種類の画面のファイルが 0 件
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';

// lint の対応表。実際に違反を出した組だけを持つ(確かめた版は、一時フォルダに入れた実物の package.json の版)。
// html-validate、Tailwind v3、Tailwind を使わない JSX と TSX は、違反を確かめていないので持たない
export const TABLE = {
  ツール: [
    { 名前: 'stylelint', 種類: ['css', 'scss', 'html'], 入れるパッケージ: { stylelint: '18.2.0' }, 種類ごとの追加のパッケージ: { css: {}, scss: { 'postcss-scss': '4.0.9' }, html: { 'postcss-html': '2.0.1' } }, 規則: ['declaration-property-value-allowed-list'] },
    { 名前: 'htmlhint', 種類: ['html'], 入れるパッケージ: { htmlhint: '1.9.2' }, 種類ごとの追加のパッケージ: { html: {} }, 規則: ['inline-style-disabled'] },
    { 名前: 'eslint', 種類: ['jsx-tsx'], 入れるパッケージ: { eslint: '10.17.0', 'eslint-plugin-better-tailwindcss': '4.12.0', 'typescript-eslint': '8.76.0' }, 種類ごとの追加のパッケージ: { 'jsx-tsx': {} }, 規則: ['better-tailwindcss/no-restricted-classes'] },
  ],
};

// 写し先の規則が 1 件もないと、呼ばれないツール(値は、要る写し先)
const NEEDS_MAPPING = { htmlhint: 'inline-style' };

export function plan(detected, table, mapping = null) {
  const 対応外 = [...detected.対応外];
  const blocked = new Set(対応外.map((x) => x.種類));
  const kinds = detected.種類.map((k) => k.名前).filter((k) => !blocked.has(k));
  const tools = [];
  const pkgs = new Map();
  for (const t of table.ツール) {
    const used = t.種類.filter((k) => kinds.includes(k));
    if (!used.length) continue;
    const need = NEEDS_MAPPING[t.名前];
    if (mapping && need && !mapping.規則.some((r) => r.写し先 === need && r.答え === 'はい')) continue;
    tools.push({ 名前: t.名前, 種類: used, 規則: t.規則 });
    for (const [n, v] of Object.entries(t.入れるパッケージ)) pkgs.set(n, v);
    for (const k of used) for (const [n, v] of Object.entries(t.種類ごとの追加のパッケージ[k] || {})) pkgs.set(n, v);
  }
  const covered = new Set(tools.flatMap((t) => t.種類));
  for (const k of kinds) if (!covered.has(k)) 対応外.push({ 種類: k, 理由: '対応表にない種類' });
  const 入れる = [];
  const すでにある = [];
  for (const [名前, 確かめた版] of [...pkgs].sort()) {
    const have = detected.すでにあるパッケージ[名前];
    if (have === undefined) 入れる.push({ 名前, 版: 確かめた版 });
    else すでにある.push({ 名前, 版の指定: have, 確かめた版 });
  }
  return { ツール: tools, 入れるパッケージ: 入れる, すでにあるパッケージ: すでにある, 対応外, tailwind: detected.tailwind };
}

function main() {
  const [file, mapFile] = process.argv.slice(2);
  if (!file) { console.error('理由: 引数がない。\nユーザーが次にすること: detect-project-kinds.mjs の結果の JSON のファイルを渡す。'); process.exit(2); }
  let detected;
  try { detected = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`理由: ${file} を JSON として読めない(${e.message})。\nユーザーが次にすること: detect-project-kinds.mjs を実行し直す。`); process.exit(1); }
  if (!Array.isArray(detected.種類) || !Array.isArray(detected.対応外) || typeof detected.すでにあるパッケージ !== 'object') {
    console.error('理由: 入力の JSON が、種類、対応外、すでにあるパッケージの欄を持たない。\nユーザーが次にすること: detect-project-kinds.mjs の出力をそのまま渡す。'); process.exit(1);
  }
  guardOrExit('検出結果', detected, '入力');
  let mapping = null;
  if (mapFile) {
    try { mapping = JSON.parse(fs.readFileSync(mapFile, 'utf8')); } catch (e) { console.error(`理由: ${mapFile} を JSON として読めない(${e.message})。\nユーザーが次にすること: 規則の仕分けの結果を書き直す。`); process.exit(1); }
    guardOrExit('規則の仕分け結果', mapping, '入力');
  }
  const result = plan(detected, TABLE, mapping);
  if (!result.ツール.length) {
    const why = result.対応外.length ? result.対応外.map((x) => `${x.種類}: ${x.理由}`).join('、') : '画面のファイル(css、scss、html、jsx、tsx)が 0 件';
    console.error(`理由: lint を入れられる種類の画面のファイルがない(${why})。\nユーザーが次にすること: 対応表にある種類(css、scss、html、Tailwind v4 の jsx と tsx)の画面のファイルがあるプロジェクトで、もう一度実行する。`);
    process.exit(3);
  }
  guardOrExit('lintの計画', result, '出力');
  console.log(JSON.stringify(result));
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
