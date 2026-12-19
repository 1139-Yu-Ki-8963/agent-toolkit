#!/usr/bin/env node
// 目的: AI が書いた規則の仕分けの JSON を、形のファイルとつながりの一覧(共通の確かめのスクリプト)で確かめ、候補の規則のすべてが 1 回ずつあることと、答えと写し先が食い違わないことを確かめる
// 引数: "<規則の仕分けの JSON>" "<値の JSON(extract-design-tokens.mjs の結果)>" "<プロジェクトのフォルダ>"
// 読むもの: 引数の 2 つの JSON、references/規則の仕分け結果.schema.json、references/規則の仕分け結果.つながり.json、プロジェクトの DESIGN.md
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ(直す箇所を標準エラーに出す)。2 は引数の誤りか、読めないファイル。3 は答えに「決まらない」がある(中止の理由を標準エラーに出す)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references');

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
  const [resultFile, tokensFile, project] = process.argv.slice(2);
  if (!project) { console.error('引数が 3 つない。仕分けの JSON、値の JSON、プロジェクトのフォルダを渡す'); process.exit(2); }
  let result, tokens;
  try { result = JSON.parse(fs.readFileSync(resultFile, 'utf8')); tokens = JSON.parse(fs.readFileSync(tokensFile, 'utf8')); }
  catch (e) { console.error(`JSON を読めない: ${e.message}`); process.exit(2); }
  guardOrExit('値', tokens, '入力');
  const run = (script, args) => spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8' });
  const shape = run('check-shape.mjs', [path.join(REF, '規則の仕分け結果.schema.json'), resultFile]);
  if (shape.status !== 0) { process.stderr.write(shape.stderr); process.exit(shape.status === 2 ? 2 : 1); }
  const links = run('check-links.mjs', [path.join(REF, '規則の仕分け結果.つながり.json'), resultFile, project]);
  if (links.status !== 0) { process.stderr.write(links.stderr); process.exit(links.status === 2 ? 2 : 1); }
  const errs = consistency(result, tokens);
  if (errs.length) { for (const e of errs) console.error(e); process.exit(1); }
  // 「決まらない」は、直して確かめ直すのでなく、スキルを中止する(終了コード 3)
  const undecided = result.規則.filter((r) => r.答え === '決まらない').map((r) => r.規則の番号);
  if (undecided.length) {
    console.error(`理由: 規則 ${undecided.join('、')} が、lint の規則のどれかで違反を出せるか決まらない。\nユーザーが次にすること: DESIGN.md のその規則の文を、値と合否が 1 つに決まる文に直してから、もう一度実行する。`);
    process.exit(3);
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
