#!/usr/bin/env node
// 目的: step 3-3 の質問の前に見せる、直す箇所を持つケースごとの塊(期待する結果の前と後、前提の状況、追加するファイル)と、ユーザーに見せる一覧の塊を、直しの案を読んだテスト計画書に写した結果から組んで出す(型は assets/手順の進め方/直しの案の表示.md)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだテスト計画書.md と 直しの案.json
// 書くもの: 標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。1 は中止(直しの案をテスト計画書に写せない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, joinList, applyFixes, listBlocks } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/show-plan.mjs "<一時フォルダのパス>" の形で実行してください。');
const fix = readJson(tmp, FILES.fix);
const r = applyFixes(fs.readFileSync(path.join(tmp, FILES.original), 'utf8'), fix);
if (r.error) stop(`直しの案を、読んだテスト計画書に写せない(${r.error})。`, '直しの案とテスト計画書を確かめてから、step 3-1 からもう一度実行する。');

const out = [];
const shown = r.cases.filter((c) => c.期待する結果 || c.前提の状況 || c.追加するファイル.length > 0);
if (shown.length === 0) out.push('直す箇所はありません。', '');
for (const c of shown) {
  out.push(
    `**ケース ${c.番号}**`,
    `- 期待する結果の前: ${c.期待する結果 ? c.期待する結果.前 : '直さない'}`,
    `- 期待する結果の後: ${c.期待する結果 ? c.期待する結果.後 : '直さない'}`,
    `- 前提の状況: ${c.前提の状況 ? `${c.前提の状況.前} → ${c.前提の状況.後}` : '直さない'}`,
    `- 追加するファイル: ${joinList(c.追加するファイル.map((f) => f.パス))}`,
    ...c.追加するファイル.flatMap((f) => f.行),
    '',
  );
}
out.push(...listBlocks(fix['ユーザーに見せる一覧'] ?? []));
process.stdout.write(out.join('\n').replace(/\n+$/, '') + '\n');
