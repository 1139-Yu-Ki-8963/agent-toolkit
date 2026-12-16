#!/usr/bin/env node
// 目的: step 6-1 で、ルールの文書ごとの決まりの取り出しの結果から、規則に振り分けた文ごとの規則の塊の骨組み(出典の引用、重さ、確かめる場所、合格の例と違反の例、採らなかった決まりを埋めたもの)を、一時フォルダの 1 ファイルに書く。実行者は、規則の番号と出典の番号を埋め、見出しの文と例を確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/rules-<番号>.json と rule-<番号>.json
// 書くもの: <一時フォルダのパス>/規則の骨組み.md。標準出力に JSON の 1 行({"skeletons": 件数})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRejected, norm, SECTIONS } from './check-extracted-rules.mjs';
import ruleDocument from './read-rule-document.js';

const { quoteText } = ruleDocument;
export const SKELETON_NAME = '規則の骨組み.md';

// ルールの文書が 2 つ以上のファイルを持つとき、出典の番号と引用の間に置く相対パス。
function relativeOf(doc, file) {
  const files = (doc.texts ?? []).map((t) => t.file);
  if (files.length < 2 || !file) return '';
  let base = path.dirname(files[0]);
  while (files.some((f) => path.relative(base, f).startsWith('..'))) base = path.dirname(base);
  return `${path.relative(base, file).split(path.sep).join('/')} `;
}

export function skeletons(docs) {
  const out = [];
  for (const { number, result, doc } of docs) {
    const byNumber = new Map((doc.candidates ?? []).map((c) => [c.番号, c]));
    for (const r of result.規則 ?? []) {
      const list = (r.番号 ?? []).map((n) => byNumber.get(n)).filter(Boolean);
      const own = list.find((c) => !isRejected(c.text, result));
      const source = (c) => `S<${number} 件目の文書の出典の番号> ${relativeOf(doc, c?.file)}`;
      const lines = [
        `### ${r.置く節 === 'Elevation & Depth' ? 'Elevation' : r.置く節}-<規則の番号>: ${r.規則の文}`,
        `- 出典: ${source(own)}「${own ? quoteText(own.text) : r.引用}」`,
        `- 重さ: ${r.重さ}`,
        `- 確かめる場所: ${r.確かめる場所}`,
        `- 合格の例: ${r.合格の例}`,
        `- 違反の例: ${r.違反の例}`,
      ];
      for (const c of list.filter((x) => x !== own)) {
        const pair = (result.食い違う決まりの組 ?? []).find((p) => norm(c.text).includes(norm(p.採らなかった側の引用)) || norm(p.採らなかった側の引用).includes(norm(c.text)));
        lines.push(`- 採らなかった決まり: ${source(c)}「${quoteText(c.text)}」(採らなかった理由: ${pair?.理由 ?? '<理由>'})`);
      }
      out.push({ section: r.置く節, text: lines.join('\n') });
    }
  }
  return out.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section)).map((x) => x.text);
}

export function write(tmp) {
  const docs = fs.readdirSync(tmp).map((f) => f.match(/^rules-(\d+)\.json$/)?.[1]).filter(Boolean).sort((a, b) => a - b).map((number) => ({
    number,
    result: JSON.parse(fs.readFileSync(path.join(tmp, `rules-${number}.json`), 'utf8')),
    doc: JSON.parse(fs.readFileSync(path.join(tmp, `rule-${number}.json`), 'utf8')),
  }));
  const list = skeletons(docs);
  fs.writeFileSync(path.join(tmp, SKELETON_NAME), list.length ? `${list.join('\n\n')}\n` : '');
  return { skeletons: list.length };
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 1 || !argv[0]) return stop('make-rule-skeletons.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-rule-skeletons.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify(write(argv[0])) + '\n');
    return 0;
  } catch (e) {
    return stop(`make-rule-skeletons.mjs が止まった(${e.code ?? String(e.message).split('\n')[0]})。`, '一時フォルダの決まりの取り出しの結果の JSON を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
