#!/usr/bin/env node
// 目的: 架空の判定の記録(合格 3、不合格 1、判定できない 1、未実施 1 の 6 件)の図の要素を、draw-figure.mjs と同じ部品で判定の結果の図の雛形の置き方にして、図のファイルの見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: なし
// 書くもの: <見本のフォルダ>/output/2026-12-01-0900/ui/figures/8-1-判定の結果の図.svg
// 終了コード: 0 は書いた。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { renderFigure } from './lib-figure.mjs';

const [outArg, ...extra] = process.argv.slice(2);
if (!outArg || extra.length > 0) {
  process.stderr.write('理由: 引数が足りない。\nユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const sums = [['合格', '3'], ['不合格', '1'], ['判定できない', '1'], ['未実施', '1']].map(([名前, 値]) => ({ 名前, 値 }));
const cases = [
  ['TC-01', '実施した', '合格', 'S-01-1: 合格', '要約の行数が 3 で、期待する結果と一致した'],
  ['TC-02', '実施した', '合格', 'S-02-1: 合格', '作業の開始の宣言が 1 回出た'],
  ['TC-03', '実施した', '合格', 'S-03-1: 合格', '中止の表示の step が 2-2 で一致した'],
  ['TC-04', '実施した', '不合格', 'S-04-1: 不合格', '期待: 上書きの前に質問を出す。実際: 質問を出さずに上書きした'],
  ['TC-05', '実施した', '判定できない', 'S-05-1: 判定できない', '実行の記録に終了コードがなく、判定の材料が足りない'],
  ['TC-06', '未実施', '', '', '1 回の実行で終わらない'],
].map(([番号, 実施したか, 合否, 実行ごとの合否, 根拠か未実施の理由]) => ({ 番号, 実施したか, 合否, 実行ごとの合否, 根拠か未実施の理由 }));
const svg = renderFigure('判定の結果の図の雛形', { 合計: sums, ケース: cases });
const dir = path.join(path.resolve(outArg), 'output', '2026-12-01-0900', 'ui', 'figures');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, '8-1-判定の結果の図.svg'), svg);
