#!/usr/bin/env node
// 目的: 止まった文の見分けの結果を確かめ、次の step と、流す担当に送る回答を決める
// 引数: "<一時フォルダのパス>/見分けの結果.json"
// 読むもの: <一時フォルダのパス>/見分けの結果.json と 計画.json と 回.json と 回の状況.json と 回答の一覧.json、検証計画書、references/ の、読み書きする JSON の形のファイルと 見分けの結果.つながり.json
// 書くもの: <一時フォルダのパス>/次の回答.md と 回の状況.json
// 終了コード: 0 は次の step を出した。1 は見分けの結果が確かめに外れた(直す箇所を標準エラーに出す)。2 は引数の誤り。5 は中止(見分けが決まらないか、3 回続けて外れた)
import fs from 'node:fs';
import path from 'node:path';
import { askPlan, linkProblems, print, readJson, REDO_LIMIT, redo, shapeProblems, stop, stopCode, usage, work, writeJson, writeText } from './plan.mjs';

stopCode.値 = 5;
const resultPath = process.argv[2];
if (!resultPath) usage('見分けの結果.json のパスを引数に渡してください。');
const { plan, tmp, file } = work(path.dirname(resultPath));
const stage = plan.段階.find((s) => s.キー === readJson(file('回.json')).キー);
const situation = readJson(file('回の状況.json'));
const real = (p) => (fs.existsSync(p) ? fs.realpathSync(p) : p);

// 欄「種類」ごとに、中身を持つ欄が決まる
function kindProblems(result) {
  const problems = [];
  const need = (ok, message) => ok || problems.push(message);
  const table = result.種類 === '表の質問';
  const added = result.種類 === '表にない質問';
  need(table === (result.表の行.length === 1), '/表の行: 種類が「表の質問」のときだけ 1 件にし、ほかは空の配列にする。');
  need(added === (result.回答 !== null), '/回答: 種類が「表にない質問」のときだけ回答の文を書き、ほかは null にする。');
  need(added === (result.根拠.length === 1), '/根拠: 種類が「表にない質問」のときだけ 1 件にし、ほかは空の配列にする。');
  need(result.種類 === '質問でない' || result.質問 !== null, '/質問: 聞かれたことを 1 文で書く。');
  need(result.根拠.every((r) => real(r.パス) === plan.検証計画書のパス), '/根拠/0/パス: 検証計画書のパス ' + plan.検証計画書のパス + ' にする。');
  return problems;
}
let problems = shapeProblems(resultPath);
let result = null;
if (problems.length === 0) {
  result = readJson(resultPath);
  if (result.種類 === '決まらない') stop('止まった文が質問かどうかか、計画書の答えが決まらない(' + String(result.質問 ?? '').slice(0, 80) + ')。', askPlan('章 11 の回答の表に、この質問の行を追加する'));
  problems = [...linkProblems(resultPath, { 番号: tmp, 引用: tmp }), ...kindProblems(result)];
}
if (problems.length > 0) {
  situation.見分けの試行 += 1;
  writeJson(file('回の状況.json'), situation);
  if (situation.見分けの試行 > REDO_LIMIT) stop('見分けの結果が 3 回続けて確かめに外れた(' + problems.join(' ') + ')。', '題材のフォルダで、もう一度依頼する。');
  redo(problems);
}
situation.見分けの試行 = 0;
let next = '5-1';
if (result.種類 === '表の質問' || result.種類 === '表にない質問') {
  if (situation.往復 >= 10) situation.止まりの外れ.push('回答の往復が 10 回に達した。');
  else {
    situation.往復 += 1;
    // 表の質問の回答は、実行者が番号で選び、文はスクリプトが検証計画書から取る
    writeText(file('次の回答.md'), (result.種類 === '表の質問' ? stage.回答[result.表の行[0].番号 - 1].回答 : result.回答.trim()) + '\n');
    next = result.種類 === '表の質問' ? '4-7' : '4-4';
  }
} else if (result.種類 === '答えられない質問') {
  situation.止まりの外れ.push('計画書から答えが決まらない質問で止まった(' + result.質問.slice(0, 100) + ')。');
}
writeJson(file('回の状況.json'), situation);
print({ 次: next });
