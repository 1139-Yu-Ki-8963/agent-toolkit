#!/usr/bin/env node
// 目的: step 4-5 の質問の前に見せる表示(シナリオごとの塊、実施する範囲ごとの件数の塊、書いた表の知らせの 2 行)を作って標準出力に出す。表示の行の決まりは assets/手順の進め方/シナリオの表示.md
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 読んだテスト計画書.json、シナリオの表の値.json、シナリオの流すか.json
// 書くもの: なし(標準出力に表示の行)
// 終了コード: 0 は表示を出した。2 は引数の誤り
import { FILES, usage, readJson } from './lib-scenarios.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/show-scenarios.mjs "<一時フォルダのパス>" の形で実行してください。');
const plan = readJson(tmp, FILES.plan);
const { シナリオ: scenarios, 実施する範囲ごとの件数: counts } = readJson(tmp, FILES.values);
const range = readJson(tmp, FILES.decisions)['案の実施する範囲'];

const out = [];
const COLS = ['流す順', '実施する範囲', '含むケース', '通す phase', '終わり方', '前提の状況', '依頼の文', '回答', '実行の回数'];
for (const s of scenarios) {
  out.push(`**${s['シナリオの番号']}**`);
  for (const c of COLS) out.push(`- ${c}: ${c === '含むケース' ? s[c].join('、') : s[c]}`);
  out.push('');
}
for (const c of counts) {
  out.push(`**${c['範囲']}**`, `- シナリオ数: ${c['シナリオ数']}`, `- 実行の回数の和: ${c['実行の回数の和']}`, '');
}
out.push(`このスキルは、実施する範囲を「${range}」として「流すか」を決めた表を、${plan['テスト計画書のパス']} の章「シナリオテストの表」に書きました。`);
out.push('実施するケースの番号が依頼にあるときは、その番号で流すシナリオを決めました。');
process.stdout.write(out.join('\n') + '\n');
