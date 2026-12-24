#!/usr/bin/env node
// 目的: detect-project-kinds.mjs の結果と、このスクリプトが持つ lint の対応表から、入れる lint のツールとパッケージと版を決め、対応表にない種類を対応外に出す。規則の仕分け結果があるときは、写す規則がない htmlhint を入れない
// 引数: "<検出結果の JSON>" "<規則の仕分け結果の JSON か、なしを表す - >" "<lint の計画の JSON を書くパス>"
// 読むもの: 引数の JSON のファイル、references/検出結果.schema.json、references/規則の仕分け結果.schema.json、references/lintの計画.schema.json
// 書くもの: lint の計画の JSON。止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は決めた。1 は入力の JSON を読めないか、入力か結果の JSON が形のファイルに合わないか、結果の JSON を書けない。2 は引数の誤り。5 は lint を入れられる種類の画面のファイルが 0 件
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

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
  // 入れる一覧を、ツールを調べた順によらず、いつも同じ並びでユーザーに見せる
  for (const [名前, 確かめた版] of [...pkgs].sort()) {
    const have = detected.すでにあるパッケージ[名前];
    if (have === undefined) 入れる.push({ 名前, 版: 確かめた版 });
    else すでにある.push({ 名前, 版の指定: have, 確かめた版 });
  }
  return { ツール: tools, 入れるパッケージ: 入れる, 入れるパッケージの引数: 入れる.map((p) => `${p.名前}@${p.版}`).join(' ') || 'なし', すでにあるパッケージ: すでにある, 対応外, tailwind: detected.tailwind };
}

function main() {
  const [file, mapFile, out] = process.argv.slice(2);
  if (!out) stop(2, '引数が 3 つない', '検出結果の JSON、規則の仕分け結果の JSON(なければ -)、lint の計画の JSON を書くパスを渡す');
  const detected = readJson('検出結果', file);
  const mapping = mapFile === '-' ? null : readJson('規則の仕分け結果', mapFile);
  const result = plan(detected, TABLE, mapping);
  if (!result.ツール.length) {
    const why = result.対応外.length ? result.対応外.map((x) => `${x.種類}: ${x.理由}`).join('、') : '画面のファイル(css、scss、html、jsx、tsx)が 0 件';
    stop(5, `lint を入れられる種類の画面のファイルがない(${why})`, '対応表にある種類(css、scss、html、Tailwind v4 の jsx と tsx)の画面のファイルがあるプロジェクトで、もう一度実行する');
  }
  writeJson('lintの計画', out, result);
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '理由の行のファイルを読めるかを確かめてから、もう一度実行する');
