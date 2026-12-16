#!/usr/bin/env node
// 目的: step 6-5 で、プロジェクトの直下に書いた DESIGN.mdの決定の記録.md を読み直し、章の並び、章ごとの行の形、選択肢、出典の番号、規則の番号、部品の決定と規則の対応、規則に振り分けた文が引用にちょうど 1 回あることを確かめ、--tmp を渡したときは、状態が新規か版更新のルールの文書の、強さの語を持つ行がすべて、記録の引用にあることも確かめる
// 引数: "<決定の記録.md のパス>" --result "<結果のフォルダ>" [--tmp "<一時フォルダのパス>"]
// 読むもの: 引数の決定の記録、--tmp のときは <一時フォルダのパス>/source-<番号>.json と rule-<番号>.json
// 書くもの: なし(標準出力に JSON の 1 行({"problems": [食い違いの 1 文], "uncovered": [引用にない強さの語の行]}))。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は食い違いも、引用にない行もない。1 は食い違いか引用にない行がある。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redoText, REMAKE } from './choices.mjs';
import { parseRecord, recordProblems } from './decision-record.mjs';
import ruleDocument from './read-rule-document.js';

const { quotesOf, uncovered } = ruleDocument;

export function check(text, docs = []) {
  const problems = recordProblems(parseRecord(text));
  const quotes = quotesOf(text);
  const missing = docs.flatMap((d) => uncovered(d.sentences ?? [], quotes).map((s) => `${s.file}:${s.line} 「${s.text}」`));
  return { problems, uncovered: missing };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/check-decision-record.mjs" "<決定の記録.md のパス>" --result "<結果のフォルダ>" [--tmp "<一時フォルダのパス>"] の形で、もう一度実行する。';
  const [file, ...rest] = argv;
  const options = new Map();
  for (let i = 0; i < rest.length; i += 2) options.set(rest[i], rest[i + 1]);
  const tmp = options.get('--tmp');
  const result = options.get('--result');
  const known = [...options].every(([k, v]) => (k === '--tmp' || k === '--result') && v);
  if (!file || !result || !known || rest.length !== options.size * 2) return stop(2, 'check-decision-record.mjs の引数の形が違う。', usage);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return stop(2, `決定の記録 ${file} を読めない(${e.code ?? e.message})。`, 'ファイルのパスと権限を確かめてから、もう一度実行する。'); }
  const docs = [];
  if (tmp) {
    try {
      for (const f of fs.readdirSync(tmp).sort()) {
        const n = f.match(/^source-(\d+)\.json$/)?.[1];
        if (!n) continue;
        const state = JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8')).状態;
        if (state === '新規' || state === '版更新') docs.push(JSON.parse(fs.readFileSync(path.join(tmp, `rule-${n}.json`), 'utf8')));
      }
    } catch (e) { return stop(2, `一時フォルダ ${tmp} の source-<番号>.json か rule-<番号>.json を読めない(${e.code ?? 'JSON の形でない'})。`, REMAKE); }
  }
  const r = check(text, docs);
  process.stdout.write(JSON.stringify(r) + '\n');
  if (r.problems.length > 0 || r.uncovered.length > 0) return stop(1, `決定の記録が、決めた形と合わない(${[...r.problems, ...r.uncovered.map((u) => `引用にない強さの語の行 ${u}`)].slice(0, 10).join('。')})。`, redoText(result, docs.flatMap((d) => uncovered(d.sentences ?? [], quotesOf(text)).map((s) => `文「${s.text}」`))));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
