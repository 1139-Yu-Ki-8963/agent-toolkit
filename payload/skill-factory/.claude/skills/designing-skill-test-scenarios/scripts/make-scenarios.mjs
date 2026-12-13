#!/usr/bin/env node
// 目的: 確かめ方が「スキルを流して確かめる」のテストケースを、列「前提の状況」「依頼の文」「回答」「実行の回数」の 4 つの値がすべて一字一句同じ行ごとに 1 つのシナリオにまとめ、シナリオの前提の状況のうち、全文かを step 3-2 で見る「- 中身:」の組を並べる。「なし」でなく、章「前提の状況として置くファイルとコマンド」の見出しにもない前提の状況があるときに中止する
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだテスト計画書.json
// 書くもの: <一時フォルダのパス>/シナリオの一覧.json(欄「シナリオの一覧」に、シナリオごとの含むケース、前提の状況、依頼の文、回答、実行の回数。欄「見る中身の組」に、前提の状況の名前とパスと行と見る範囲の行)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はまとめた。1 は中止。2 は引数の誤り
import { FILES, stop, usage, readJson, writeJson, joinList, byNumber } from './lib-scenarios.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('引数が足りない。node scripts/make-scenarios.mjs "<一時フォルダのパス>" の形で実行してください。');
const plan = readJson(tmp, FILES.plan);

const KEYS = ['前提の状況', '依頼の文', '回答', '実行の回数'];
const groups = new Map();
for (const row of plan['スキルを流して確かめる行']) {
  // 4 つの値を、区切りの文字を持たない JSON の配列にして鍵にする
  const key = JSON.stringify(KEYS.map((k) => row[k]));
  if (!groups.has(key)) groups.set(key, { 含むケース: [], ...Object.fromEntries(KEYS.map((k) => [k, row[k]])) });
  groups.get(key)['含むケース'].push(row['番号']);
}
const scenarios = [...groups.values()].map((s) => ({ ...s, 含むケース: [...s['含むケース']].sort(byNumber) }));

const heads = new Map(plan['前提の状況'].map((s) => [s['名前'], s]));
const unknown = [...new Set(scenarios.map((s) => s['前提の状況']).filter((n) => n !== 'なし' && !heads.has(n)))];
if (unknown.length > 0) {
  stop(`前提の状況 ${joinList(unknown)} の中身が、テスト計画書の章「前提の状況として置くファイルとコマンド」にない。`, 'designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。');
}

// 全文かを見るのは、シナリオが使う前提の状況の「- 中身:」の組だけ。「- 元のファイル:」の組は、変える箇所の組の形なので見ない
const used = [...new Set(scenarios.map((s) => s['前提の状況']).filter((n) => n !== 'なし'))];
const toSee = used.flatMap((n) => heads.get(n)['組'].filter((g) => g['種類'] === '中身').map((g) => ({ 前提の状況: n, パス: g['パス'], 行: g['行'], 見る範囲: g['見る範囲'] })));
writeJson(tmp, FILES.scenarios, { シナリオの一覧: scenarios, 見る中身の組: toSee });
