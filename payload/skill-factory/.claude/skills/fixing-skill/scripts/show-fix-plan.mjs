#!/usr/bin/env node
// 目的: 直しの記録の承認の質問の前に見せる文面(見出しと 2 行、直しの記録の対ごとの「指摘 <指摘の番号>(<種類>)」の塊、「承認のあとに AI が行う作業」の塊)を、assets/手順の進め方/直しの承認の表示.md の形で標準出力に出す
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>"
// 読むもの: <一時フォルダのパス>/仕分けの結果.json と 直しの記録.json
// 書くもの: なし(標準出力に文面。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は出した。1 は中止(一時フォルダのファイルを読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop } from './read-markdown.mjs';
import { shown } from './apply-fixes.mjs';

const byNumber = (a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b));

export function fixPlanText(target, sorted, pairs) {
  const numbers = [...new Set(pairs.map((p) => String(p.指摘の番号)))].sort(byNumber);
  const name = path.basename(String(target).replace(/\/+$/, ''));
  const out = [
    `**${numbers.join('、')} の不合格を直すために、${name} を直す承認を求めます**`,
    '- 止まっていること: この直しの承認待ち',
    '- 段階: スキル開発の流れの 8 番目(テスト実行)。突き合わせの指摘の一覧から直すときは 6 番目(静的検証)',
  ];
  for (const p of pairs) {
    const s = sorted.find((x) => String(x.番号) === String(p.指摘の番号)) ?? {};
    out.push('', `**指摘 ${p.指摘の番号}(${s.種類 ?? ''})**`,
      `- ファイル: ${shown(target, p.ファイル)}`,
      `- 起きたこと: ${s.起きたこと ?? ''}`,
      `- 直す理由: ${s.直す理由 ?? ''}`,
      `- 変わる動き: ${s.変わる動き ?? 'なし'}`,
      `- step の変更: ${p['step の変更'] ?? 'なし'}`,
      `- 前の文: ${p.前の文}`,
      `- 後の文: ${p.後の文}`);
  }
  out.push('', '**承認のあとに AI が行う作業**', '- 流し直し: AI は、直したケースに応じて designing-skill-test-scenarios と testing-skill-with-template で流し直す');
  return out.join('\n') + '\n';
}

function main(argv) {
  const [tmp, target] = argv;
  if (!tmp || !target) {
    process.stderr.write('呼び出しの誤り: node scripts/show-fix-plan.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  const read = (name) => { const p = path.join(tmp, name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(1, `${p} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); } };
  process.stdout.write(fixPlanText(target, read('仕分けの結果.json').指摘 ?? [], read('直しの記録.json').直し ?? []));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
