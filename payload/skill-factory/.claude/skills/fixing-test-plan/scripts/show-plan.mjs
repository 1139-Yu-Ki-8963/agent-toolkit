#!/usr/bin/env node
// 目的: step 3-4 の質問の前に見せる、直す箇所を持つケースごとの塊(期待する結果の前と後、前提の状況、追加するファイル)と、ユーザーに見せる一覧の塊を、直しの案を読んだテスト計画書に写した結果から組んで出す(型は assets/手順の進め方/直しの案の表示.md)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだテスト計画書.md と 直しの案.json。形の確かめのための references/ の、直しの案.schema.json、直しの案.つながり.json と、つながりの一覧が指す 読んだ判定の記録.json、種別の表.json、期待の根拠のファイルと、load-ajv.mjs が読む Ajv 一式
// 書くもの: 標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。1 は中止(読んだテスト計画書の写しを読めない、直しの案が形かつながりに合わない、直しの案をテスト計画書に写せない)。2 は引数の誤りか、形の確かめを実行できない(Ajv 一式がない)
import { FILES, stop, usage, readJson, readOriginal, joinList, applyFixes, listBlocks } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('node scripts/show-plan.mjs "<一時フォルダのパス>"');
const fix = readJson(tmp, FILES.fix);
const r = applyFixes(readOriginal(tmp), fix);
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
// 塊の間に入れた空の行が最後に残るので、末尾の改行を 1 つにそろえる
process.stdout.write(out.join('\n').replace(/\n+$/, '') + '\n');
