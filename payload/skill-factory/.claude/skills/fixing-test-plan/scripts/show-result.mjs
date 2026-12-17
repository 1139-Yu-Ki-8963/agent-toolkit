#!/usr/bin/env node
// 目的: 修正の結果(見出し「修正の結果」、直したケースの番号、ユーザーに見せる一覧の塊、designing-skill-test-scenarios と testing-skill-with-template への依頼の文)を出す(型は assets/手順の進め方/修正の結果の表示.md)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだ判定の記録.json、読んだテスト計画書.md、直しの案.json
// 書くもの: 標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。1 は中止(直しの案をテスト計画書に写せない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, joinList, applyFixes, listBlocks } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/show-result.mjs "<一時フォルダのパス>" の形で実行してください。');
const record = readJson(tmp, FILES.record);
const fix = readJson(tmp, FILES.fix);
const r = applyFixes(fs.readFileSync(path.join(tmp, FILES.original), 'utf8'), fix);
if (r.error) stop(`直しの案を、読んだテスト計画書に写せない(${r.error})。`, '直しの案とテスト計画書を確かめてから、もう一度実行する。');
// 直したケースの番号は、期待する結果か前提の状況を直すケースの番号を、小さい順に読点で区切って並べたもの
const fixed = joinList(r.fixed);
const plan = record['テスト計画書のパス'];
const out = ['**修正の結果**', `- 直したケースの番号: ${fixed}`, '', ...listBlocks(fix['ユーザーに見せる一覧'] ?? [])];
if (out[out.length - 1] !== '') out.push('');
if (r.fixed.length === 0) out.push('直したケースがないので、シナリオテストの表の作り直しとテストは依頼しません。');
else {
  out.push(
    `次に、designing-skill-test-scenarios に「${plan} にシナリオテストの表を追加して。実施するケースの番号は ${fixed}」と依頼してください。`,
    `できたら、testing-skill-with-template に「${plan} を ${record['出力先のフォルダ']} にテストして」と依頼してください。`,
    '直したケースがすべて合格するなら、修正は終わりです。',
  );
}
process.stdout.write(out.join('\n') + '\n');
