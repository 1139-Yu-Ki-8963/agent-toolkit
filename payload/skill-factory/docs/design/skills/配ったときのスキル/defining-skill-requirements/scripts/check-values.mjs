#!/usr/bin/env node
// 目的: AI が決めて一時フォルダに書いた途中の値の JSON が、その step の値の名前をすべて持ち、空でないかを確かめる
// 引数: <step の番号> "<途中の値の JSON>"
// 読むもの: 途中の値の JSON
// 書くもの: なし
// 終了コード: 0 は合格。1 は外れ(標準エラーに、外れの行を出す)。2 は引数の誤り。3 は JSON を読めない
import fs from 'node:fs';

// step ごとの、値の名前。true の値は、0 件の一覧を許す
const NAMES = {
  '3-1': { '項目の振り分け': false, 'まとめた文': false, '読みの候補の一覧': true },
  '4-1': { '調査の対象': false },
  '4-2': { '先の調査の結果': false, '既にあるものとの関係の判定': false },
  '4-3': { '最初の問いの一覧': true },
  '5-1': { '調査の結果': false },
  '6-1': { '事実確認の一覧': false },
  '7-1': { 'いま問う問い': true },
  '8-1': { '答えを反映した下書き': false, '答えの一覧': true },
};
const [step, file] = process.argv.slice(2);
if (process.argv.length !== 4 || !NAMES[step]) { console.error(`引数の数が違う。渡し方: node scripts/check-values.mjs <${Object.keys(NAMES).join('|')}> "<途中の値の JSON>"`); process.exit(2); }
const stop = (reason) => { console.error('理由: ' + reason + '\nユーザーが次にすること: もう一度実行する。'); process.exit(3); };
let value;
try { value = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`${file} を読めない(${e.message})。`); }
const problems = [];
const empty = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'object' && Object.keys(v).length === 0);
for (const [name, zero] of Object.entries(NAMES[step])) {
  if (!Object.hasOwn(value ?? {}, name)) problems.push(`/${name}: 値がない。直し方: 欄「${name}」を書く。`);
  else if (empty(value[name]) && !(zero && Array.isArray(value[name]))) problems.push(`/${name}: 値が空。直し方: step ${step} で決めた値を書く。`);
}
for (const name of Object.keys(value ?? {})) if (!NAMES[step][name] && NAMES[step][name] !== false) problems.push(`/${name}: この step の値でない。直し方: 欄を消す。`);
if (problems.length > 0) { console.error(problems.join('\n')); process.exit(1); }
