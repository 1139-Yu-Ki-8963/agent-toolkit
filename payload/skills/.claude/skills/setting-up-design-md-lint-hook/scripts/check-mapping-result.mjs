#!/usr/bin/env node
// 目的: 形とつながりの確かめを通った規則の仕分け結果で、候補の規則のすべてが 1 回ずつあることと、答えと写し先が食い違わないことを確かめる
// 引数: "<規則の仕分け結果の JSON>" "<値と規則の JSON(extract-design-tokens.mjs の結果)>"
// 読むもの: 引数の 2 つの JSON、references/値.schema.json、references/規則の仕分け結果.schema.json
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す。外れのほかで止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
// 終了コード: 0 は合う。1 は規則の仕分け結果の外れ(形のファイルに合わないときを含む)。2 は引数の誤りか、値と規則の JSON を読めないか形のファイルに合わない。5 は答えに「決まらない」がある
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

// 食い違いを、直す箇所の分かる文にして返す
export function consistency(result, tokens) {
  const errs = [];
  const want = tokens.規則.filter((r) => r.候補).map((r) => r.番号);
  const seen = new Map();
  for (const r of result.規則) seen.set(r.規則の番号, (seen.get(r.規則の番号) || 0) + 1);
  for (const n of want) if (!seen.has(n)) errs.push(`規則 ${n} の行がない。候補の規則は 1 件ずつ答える`);
  for (const [n, c] of seen) {
    if (!want.includes(n)) errs.push(`規則 ${n} は候補でない(確かめる場所に「コード」を持たない)。行を消す`);
    if (c > 1) errs.push(`規則 ${n} の行が ${c} 件ある。1 件にする`);
  }
  for (const r of result.規則) {
    if (r.答え === 'はい' && r.写し先 === 'なし') errs.push(`規則 ${r.規則の番号}: 答えが「はい」なのに写し先が「なし」。写し先を選ぶ`);
    if (r.答え !== 'はい' && r.写し先 !== 'なし') errs.push(`規則 ${r.規則の番号}: 答えが「${r.答え}」なのに写し先が「${r.写し先}」。写し先を「なし」にする`);
  }
  return errs;
}

function main() {
  const [resultFile, tokensFile] = process.argv.slice(2);
  if (!tokensFile) stop(2, '引数が 2 つない', '規則の仕分け結果の JSON と、値と規則の JSON を渡す');
  const tokens = readJson('値', tokensFile, 2);
  const result = readJson('規則の仕分け結果', resultFile);
  const errs = consistency(result, tokens);
  if (errs.length) { for (const e of errs) console.error(e); process.exit(1); }
  // 「決まらない」は、JSON を直しても答えが出ないので、外れ(1)と別の終了コードで、スキルを中止させる
  const undecided = result.規則.filter((r) => r.答え === '決まらない').map((r) => r.規則の番号);
  if (undecided.length) stop(5, `規則 ${undecided.join('、')} が、lint の規則のどれかで違反を出せるか決まらない`, 'DESIGN.md のその規則の文を、値と合否が 1 つに決まる文に直してから、もう一度実行する');
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '理由の行のファイルを読めるかを確かめてから、もう一度実行する');
