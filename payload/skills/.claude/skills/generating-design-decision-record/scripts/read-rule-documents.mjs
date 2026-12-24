#!/usr/bin/env node
// 目的: step 4-1 で、ルールの場所の一覧の 1 件ごとに、1 から数えた番号を付けて、種類と雛形の使い方を決め、文書を読み、既にある出典と比べ、文を振り分けるスクリプトを、この順に子のプロセスで実行する。雛形を使う件と、作り直さない件は、残りのスクリプトを実行せずに次の件へ進む。中止になった件があれば、そこで止まる
// 引数: "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所のファイルかフォルダの絶対パスか URL>"...(1 件以上)
// 読むもの: 同じフォルダの decide-rule-source.mjs、read-rule-document.js、compare-existing-source.mjs、classify-sentences.mjs の終了コードと標準出力と標準エラー
// 書くもの: 4 つのスクリプトが書く <一時フォルダのパス>/source-<番号>.json、rule-<番号>.json、振り分け-<番号>.json。標準出力に JSON の 1 行({"ルールの文書": [{"番号", "場所", "雛形", "状態"}]}。雛形は「使う」か「使わない」。状態は「新規」「版更新」「作り直さない」「雛形を使う」のどれか)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべての件を処理した。1 は雛形の元と違うか、場所がないか、ネットワークにつながらない件がある。2 は呼び出しの誤りか、読めないか書けない件がある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 残りのスクリプトを実行せずに次の件へ進むことを、子のスクリプトが伝える終了コード
const NEXT_DOCUMENT = 5;
// ルールの文書 1 件の本文を 1 行の JSON で出しても切れない大きさ
const MAX_OUTPUT = 64 * 1024 * 1024;

const runScript = (name, args) => spawnSync(process.execPath, [path.join(HERE, name), ...args], { encoding: 'utf8', maxBuffer: MAX_OUTPUT });

// ルールの場所 1 件を処理する。中止のときは { code, reason, next } を、処理できたときは { row } を返す。
export function processOne(project, tmp, location, number, run = runScript) {
  const n = String(number);
  let last = {};
  for (const [name, args] of [
    ['decide-rule-source.mjs', [location, tmp, n]],
    ['read-rule-document.js', [location, project, tmp, n]],
    ['compare-existing-source.mjs', [tmp, n]],
    ['classify-sentences.mjs', [tmp, n]],
  ]) {
    const r = run(name, args);
    if (r.status !== 0 && r.status !== NEXT_DOCUMENT) {
      const line = (head) => String(r.stderr ?? '').split('\n').find((l) => l.startsWith(head))?.slice(head.length);
      return {
        code: r.status === 1 ? 1 : 2,
        reason: `ルールの文書 ${n} 件目(${location})で止まった。${line('理由: ') ?? `${name} が、理由を出さずに終わった(${r.error?.message ?? `終了コード ${r.status}`})。`}`,
        next: line('ユーザーが次にすること: ') ?? 'ルールの文書の場所を確かめてから、もう一度依頼する。',
      };
    }
    // 雛形と状態は、種類を決めるスクリプトと、既にある出典と比べるスクリプトだけが出す
    if (name === 'decide-rule-source.mjs' || name === 'compare-existing-source.mjs') last = JSON.parse(r.stdout);
    if (r.status === NEXT_DOCUMENT) break;
  }
  return { row: { 番号: number, 場所: location, 雛形: last.雛形 === '使わない' ? '使わない' : '使う', 状態: last.状態 } };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 3 || argv.some((a) => !a)) return stop(2, 'read-rule-documents.mjs の引数が、プロジェクトのフォルダ、一時フォルダ、1 件以上のルールの場所でない。', 'node "<SKILL.md があるフォルダ>/scripts/read-rule-documents.mjs" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<ルールの場所>"... の形で、もう一度実行する。');
  const [project, tmp, ...locations] = argv;
  const rows = [];
  for (const [i, location] of locations.entries()) {
    const r = processOne(project, tmp, location, i + 1);
    if (r.code) return stop(r.code, r.reason, r.next);
    rows.push(r.row);
  }
  process.stdout.write(`${JSON.stringify({ ルールの文書: rows })}\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
