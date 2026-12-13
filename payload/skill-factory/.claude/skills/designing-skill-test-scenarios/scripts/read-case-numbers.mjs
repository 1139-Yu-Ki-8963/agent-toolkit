#!/usr/bin/env node
// 目的: 依頼の実施するケースの番号を、「すべて」か、読点か半角のコンマで区切った半角の整数の並びとして読み、確かめ方が「スクリプトで確かめる」の行の番号を除いて、実施するスキルを流して確かめるケースの番号にする。読めないとき、すべてスクリプトで確かめるケースのとき、スキルを流して確かめる行にない番号があるときに中止する
// 引数: "<一時フォルダのパス>" "<実施するケースの番号>"(「すべて」か番号の並び)
// 読むもの: <一時フォルダのパス>/読んだテスト計画書.json
// 書くもの: <一時フォルダのパス>/実施するケースの番号.json(欄「実施するスキルを流して確かめるケースの番号」に「すべて」か、小さい順の番号の一覧)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は読んだ。1 は中止。2 は引数の誤り
import { FILES, stop, usage, readJson, writeJson, joinList, byNumber } from './lib-scenarios.mjs';

const [tmp, value] = process.argv.slice(2);
if (!tmp || value === undefined) usage('引数が足りない。node scripts/read-case-numbers.mjs "<一時フォルダのパス>" "<実施するケースの番号>" の形で実行してください。');
const plan = readJson(tmp, FILES.plan);

let selected = 'すべて';
if (value.trim() !== 'すべて') {
  // 区切りは読点か半角のコンマ。区切りの前後の空白は読まない
  const parts = value.split(/[、,]/).map((p) => p.trim());
  if (parts.some((p) => !/^[0-9]+$/.test(p))) {
    stop(`実施するケースの番号 ${value} を、読点か半角のコンマで区切った整数の並びとして読めない。`, '依頼の文の番号を「4、5、6」の形に直して、もう一度実行する。');
  }
  // 番号は、先頭の 0 を除いた形でテスト計画書の番号と比べる。同じ番号が 2 回以上あれば 1 つにする
  const asked = [...new Set(parts.map((p) => String(Number(p))))].sort(byNumber);
  const scriptRows = new Set(plan['スクリプトで確かめる行の番号']);
  selected = asked.filter((n) => !scriptRows.has(n));
  if (selected.length === 0) {
    stop(`実施するケースの番号 ${joinList(asked)} は、すべてスクリプトで確かめるケースである。`, '依頼の文にスキルを流して確かめるケースの番号を書いて、もう一度実行する。');
  }
  const runRows = new Set(plan['スキルを流して確かめる行'].map((r) => r['番号']));
  const notRun = selected.filter((n) => !runRows.has(n));
  if (notRun.length > 0) {
    stop(`実施するケースの番号 ${joinList(notRun)} が、テスト計画書のスキルを流して確かめるテストケースにない。`, 'テスト計画書のテストケースの表の番号を確かめ、依頼の中の番号を直してから、もう一度実行する。');
  }
}
writeJson(tmp, FILES.selected, { 実施するスキルを流して確かめるケースの番号: selected });
