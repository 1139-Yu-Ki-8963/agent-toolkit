#!/usr/bin/env node
// 目的: 当日の成果の JSON から、報告に載せる 6 個までの成果を選び、本日の成果の報告の文面を作って標準出力に出す
// 引数: "<当日の成果の JSON のパス>"
// 読むもの: <当日の成果の JSON のパス>、references/当日の成果.schema.json、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(文面を標準出力に出す)
// 終了コード: 0 は出せた。1 は JSON が形に合わない。2 は引数の誤りか、読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const SCHEMA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '当日の成果.schema.json');
// 報告に並べる種類の順
const ORDER = ['調べたこと', '問題点', '優先順位', '改善の方向'];

// 報告に載せる成果の上限
const MAX = 6;

export function render(outcome) {
  // 上限を超えるときは、読む人の次の作業を変える成果を先に残す。同じ答えの中は、JSON の順のまま残す
  const first = [...outcome.成果].sort((a, b) => (b.次の作業を変えるか === 'はい') - (a.次の作業を変えるか === 'はい'));
  // 読む人が、調べたことから改善の方向へ順に読めるように、種類の順に並べる。同じ種類の中は、選んだ順のまま残す
  const sorted = first.slice(0, MAX).sort((a, b) => ORDER.indexOf(a.種類) - ORDER.indexOf(b.種類));
  const lines = sorted.map((o) => `- ${o.文}${o.作業した人 === '判別できない' ? '(だれの作業かは、材料から判別できない)' : ''}`);
  return ['**本日の成果**', ...lines].join('\n');
}

function fail(reason, next, code) {
  console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`);
  return code;
}

function main(args) {
  if (args.length !== 1 || !args[0]) return fail('引数が 1 つでない。', 'node show-report.mjs "<当日の成果の JSON のパス>" の形で実行する。', 2);
  const r = checkShape(SCHEMA, args[0]);
  if (r.code !== 0) return fail(`当日の成果の JSON を読めないか、形に合わない(${r.lines.join('、')})。`, '一時フォルダのファイルと、前提ツールの ajv、ajv-formats、ajv-keywords があるかを確かめてから、もう一度実行する。', r.code);
  console.log(render(JSON.parse(fs.readFileSync(args[0], 'utf8'))));
  return 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
