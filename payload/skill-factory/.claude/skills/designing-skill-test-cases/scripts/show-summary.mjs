#!/usr/bin/env node
// 目的: 出力先のフォルダのテスト計画書から、章「テスト観点の一覧」の表の行の数、章「テストケースの一覧」の表の行の数と確かめ方ごとの数、章「網羅の証明」の 1 行の結論を読み、テスト計画書の要点の表示(型は assets/手順の進め方/テスト計画書の要点の表示.md)を出す
// 引数: "<出力先のフォルダ>"
// 読むもの: <出力先のフォルダ>/テスト計画書.md
// 書くもの: なし(標準出力に、テスト計画書の要点の表示の 5 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は表示を出した。1 はテスト計画書を読めないか、表か結論の行がない。2 は引数の誤り
import fs from 'node:fs';
import { tableIn, chapterLines } from './lib-plan.mjs';

const [outArg] = process.argv.slice(2);
if (!outArg) {
  console.error('引数が足りない。node scripts/show-summary.mjs "<出力先のフォルダ>" の形で実行してください。');
  process.exit(2);
}
const file = `${outArg.replace(/\/+$/, '')}/テスト計画書.md`;
const stop = (reason) => {
  console.error(`理由: ${reason}`);
  console.error('ユーザーが次にすること: テスト計画書の章「テスト観点の一覧」「テストケースの一覧」「網羅の証明」を確かめてから、もう一度実行する。');
  process.exit(1);
};
let text;
try { text = fs.readFileSync(file, 'utf8'); } catch { stop(`${file} を読めない。`); }
const views = tableIn(text, 'テスト観点の一覧');
const cases = tableIn(text, 'テストケースの一覧');
if (!views || !cases) stop(`${file} が、章「テスト観点の一覧」か章「テストケースの一覧」の表を持たない。`);
const col = cases.header.indexOf('確かめ方');
const count = (m) => cases.rows.filter((r) => r[col] === m).length;
const conclusion = (chapterLines(text, '網羅の証明') || []).map((l) => l.trim()).find((l) => /^対象 \d+ のうち、ケースあり \d+、実行環境で作れない \d+、未対応 \d+$/.test(l));
if (!conclusion) stop(`${file} の章「網羅の証明」が、1 行の結論を持たない。`);
process.stdout.write([
  '**テスト計画書の要点**',
  `- 1. テスト観点: ${views.rows.length} 件(分類 7 つ)`,
  `- 2. テストケース: ${cases.rows.length} 件(スクリプトで確かめる ${count('スクリプトで確かめる')} 件、スキルを流して確かめる ${count('スキルを流して確かめる')} 件)`,
  `- 3. 網羅の証明: ${conclusion}`,
  `- 全文: ${file}`,
].join('\n') + '\n');
