#!/usr/bin/env node
// 目的: step 3-1 が使う部品として、画面のファイルの中の、部品の候補になりうる場所(ファイル、行、そうみた理由)を、3 種類の見つけ方で探す。collect-inventory.mjs が読み込む
// 引数: "<画面の見た目の現状調査結果.json のパス>" "<プロジェクトのフォルダ>"(標準出力に、候補になりうる場所の一覧の JSON を出す)
// 読むもの: 引数の 2 つ。JSON の「調べた範囲.ファイル」が挙げる画面のファイル。assets/画面のファイルの書き方.json(project-files.mjs 経由。拡張子の分類)
// 書くもの: なし
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extsOf } from './project-files.mjs';

export const REASON_BUILD = 'スクリプトの中で HTML の文字を組み立てている行';
export const REASON_COMBO = '2 か所以上で同じクラスの組み合わせを持つのに、部品に集まっていない要素';
export const REASON_TYPE = '種類の属性を実行のときに組み立てている要素';

// スクリプトを書けるファイルは、設定の JSON の拡張子の分類のうち、スタイルのほかの 4 つ。
const SCRIPT_EXTS = extsOf('マークアップ', '部品', 'スクリプト', 'テンプレート');
// 1 種類目: 要素や HTML の文字を、スクリプトで組み立てる書き方。
const BUILD = /\b(?:createElement|createElementNS|insertAdjacentHTML|outerHTML|innerHTML)\b|\.className\s*\+?=|\.classList\.(?:add|toggle)\(|(["'`])[^"'`\n]*<[A-Za-z][\w:-]*(?:[\s>/])[^\n]*\1/;
// 2 種類目: スクリプトの文字列にあるクラスの並び。
const CLASS_LITERALS = [
  /(?:\.className\s*\+?=|\bclassName\s*:)\s*(["'`])([^"'`$\n]+)\1/g,
  /\bclass\s*:\s*(["'`])([^"'`$\n]+)\1/g,
  /setAttribute\(\s*["']class["']\s*,\s*(["'`])([^"'`$\n]+)\1/g,
  /\.classList\.(?:add|toggle)\(\s*((?:["'][^"'$\n]+["']\s*,?\s*)+)\)/g,
];
// 3 種類目のうち、スクリプトが種類の属性を組み立てる書き方。
const TYPE_BUILD = /setAttribute\(\s*["']type["']\s*,\s*(?!["'`])[^)\s][^)]*\)/;

// classes は、クラスの文字列の並びから、クラスの集合を作る。2 つ以上のクラスを持つ組み合わせだけを返す。
const comboOf = (text) => {
  const classes = [...new Set([...text.matchAll(/[^\s"',`]+/g)].map((m) => m[0]))].sort();
  return classes.length >= 2 ? classes.join(' ') : null;
};

// inv は画面の見た目の現状調査結果。texts は、画面のファイルのパス(プロジェクトのフォルダからの相対)から、文の行の配列への対応。extra は、collect-inventory.mjs が集めた種類の属性の保留の場所。
export function findPlaces(inv, texts, extra = []) {
  const taken = new Set(inv.部品.flatMap((p) => p.出現.map((o) => `${o.ファイル}:${o.行}`)));
  const found = new Map();
  const add = (file, line, reason) => found.set(`${file}\n${line}\n${reason}`, { ファイル: file, 行: line, そうみた理由: reason });
  const combos = new Map();
  for (const [file, lines] of texts) {
    if (!SCRIPT_EXTS.has(path.extname(file).toLowerCase())) continue;
    lines.forEach((text, i) => {
      const n = i + 1;
      if (taken.has(`${file}:${n}`)) return;
      if (BUILD.test(text)) add(file, n, REASON_BUILD);
      if (TYPE_BUILD.test(text)) add(file, n, REASON_TYPE);
      for (const re of CLASS_LITERALS) {
        for (const m of text.matchAll(re)) {
          const combo = comboOf(m[2] ?? m[1]);
          if (combo === null) continue;
          if (!combos.has(combo)) combos.set(combo, []);
          combos.get(combo).push([file, n]);
        }
      }
    });
  }
  for (const [combo, where] of combos) {
    const unique = new Set(where.map(([f, n]) => `${f}:${n}`));
    if (unique.size < 2) continue;
    for (const key of unique) {
      const at = key.lastIndexOf(':');
      add(key.slice(0, at), Number(key.slice(at + 1)), `${REASON_COMBO}(クラス: ${combo})`);
    }
  }
  for (const e of extra) add(e.ファイル, e.行, REASON_TYPE);
  const places = [...found.values()].sort((a, b) => (a.ファイル < b.ファイル ? -1 : a.ファイル > b.ファイル ? 1 : a.行 - b.行 || (a.そうみた理由 < b.そうみた理由 ? -1 : 1)));
  return { 場所: places };
}

function main(argv) {
  if (argv.length !== 2 || argv.some((a) => !a)) {
    process.stderr.write('理由: find-candidate-places.mjs の引数が 2 つでない。\nユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/find-candidate-places.mjs" "<画面の見た目の現状調査結果.json のパス>" "<プロジェクトのフォルダ>" の形で、もう一度実行する。\n');
    return 2;
  }
  try {
    const inv = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    const texts = new Map();
    for (const f of inv.調べた範囲.ファイル) {
      const full = path.join(argv[1], f.パス);
      if (fs.existsSync(full)) texts.set(f.パス, fs.readFileSync(full, 'utf8').split(/\r?\n/));
    }
    process.stdout.write(JSON.stringify(findPlaces(inv, texts), null, 2) + '\n');
    return 0;
  } catch (e) {
    process.stderr.write(`理由: 読めない(${String(e.message).split('\n')[0]})。\nユーザーが次にすること: パスと中身を確かめてから、もう一度実行する。\n`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
