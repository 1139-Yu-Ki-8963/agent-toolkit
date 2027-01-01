#!/usr/bin/env node
// 目的: 実行日時のフォルダの判定の記録から、シナリオテストの結果の表示(見出し「<テスト対象のスキルの名前> のシナリオテストを実行しました」の塊と、見出し「承認のあとに AI が行う作業」の塊)を、assets/手順の進め方/結果の表示.md の型のとおりに組んで標準出力に出す
// 引数: "<実行日時のフォルダ>"
// 読むもの: <実行日時のフォルダ>/判定の記録.md
// 書くもの: なし(表示の行を標準出力に出す)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。1 は中止(判定の記録を読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [runDir] = process.argv.slice(2);
if (!runDir) {
  process.stderr.write('呼び出しの誤り: node scripts/show-result.mjs "<実行日時のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const recordPath = path.join(runDir, '判定の記録.md');
let lines;
try {
  lines = fs.readFileSync(recordPath, 'utf8').split(/\r?\n/);
} catch {
  process.stderr.write(`理由: ${recordPath} を読めない。\nユーザーが次にすること: 実行日時のフォルダに判定の記録.md があるかを確かめてから、もう一度実行する。\n`);
  process.exit(1);
}
const value = (re) => (lines.map((l) => re.exec(l)).find(Boolean) ?? [])[1]?.trim() ?? '';
const name = value(/^# 判定の記録: (.+)$/);
const folder = value(/^- テスト対象のスキルのフォルダ: (.+)$/);
// 章「## <名前>」の表の、見出しの行を除いた行のセル
const tableRows = (chapter) => {
  const start = lines.findIndex((l) => l.trim() === `## ${chapter}`);
  if (start < 0) return [];
  const rows = [];
  let seen = 0;
  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    if (!lines[i].startsWith('|')) continue;
    seen++;
    if (seen > 2) rows.push(lines[i].split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()));
  }
  return rows;
};
const [pass = 0, fail = 0, unknown = 0] = (tableRows('合計')[0] ?? []).map(Number);
const executed = pass + fail + unknown;
// 流したシナリオは、ケースごとの判定の列「実行ごとの合否」に出るシナリオの番号(スクリプトで確かめるケースの「スクリプト」を除く)
const scenarios = [...new Set(tableRows('ケースごとの判定').flatMap((r) => [...String(r[3] ?? '').matchAll(/(?:^|、)\s*([^、:]+?)-\d+:/g)].map((m) => m[1].trim())))]
  .sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
const needsFix = fail + unknown > 0;
process.stdout.write([
  `**${name} のシナリオテストを実行しました**`,
  `- 止まっていること: ${needsFix ? 'fixing-skill での仕分け待ち' : 'なし'}`,
  '- 段階: スキル開発の流れの 8 番目(テスト実行)',
  `- 判定の記録: ${recordPath}`,
  `- 結果: ${executed} 件中、合格 ${pass} 件、不合格 ${fail} 件、判定できない ${unknown} 件`,
  `- 流したシナリオ: ${scenarios.length > 0 ? scenarios.join('、') : 'なし'}`,
  '',
  '**承認のあとに AI が行う作業**',
  needsFix ? `- 依頼: AI は、fixing-skill に「${folder} を、判定の記録 ${recordPath} に沿って直して」と依頼する` : '- 依頼: なし',
  '',
].join('\n'));
