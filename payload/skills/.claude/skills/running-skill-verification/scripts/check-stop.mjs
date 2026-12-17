#!/usr/bin/env node
// 目的: 止まった文の見分けの結果を確かめ、次の step と、流す担当に送る回答を決める
// 引数: "<一時フォルダのパス>/見分けの結果.json"
// 読むもの: <一時フォルダのパス>/見分けの結果.json と 計画.json と 回.json、検証計画書
// 書くもの: <一時フォルダのパス>/次の回答.md と 回の状況.json
// 終了コード: 0 は次の step を出した。1 は中止(見分けが決まらないか、結果の形が違う)。2 は引数の誤り
import path from 'node:path';
import { print, quoteHolds, readJson, stop, usage, work, writeJson, writeText } from './plan.mjs';

const resultPath = process.argv[2];
if (!resultPath) usage('見分けの結果.json のパスを引数に渡してください。');
const { plan, file } = work(path.dirname(resultPath));
const run = readJson(file('回.json'));
const stage = plan.段階.find((s) => s.キー === run.キー);
const todo = path.dirname(path.resolve(resultPath)) + ' を消してから、もう一度依頼する。';
const result = readJson(resultPath);
const kinds = ['表の質問', '表にない質問', '答えられない質問', '質問でない'];
if (result.種類 === '決まらない') stop('止まった文が質問かどうかが決まらない(' + String(result.質問 ?? '').slice(0, 80) + ')。', '回の記録の会話を確かめ、検証計画書の章 11 に回答の行を追加してから、もう一度依頼する。');
if (!kinds.includes(result.種類)) stop('見分けの結果の欄「種類」が、決めた値でない。', todo);
const situation = readJson(file('回の状況.json'));
// 表の質問の回答は、実行者が番号で選び、文はスクリプトが検証計画書から取る
const answer = result.種類 === '表の質問' ? stage.回答[result.回答の番号 - 1]?.回答 : String(result.回答 ?? '').trim();
if (result.種類 === '表の質問' && answer === undefined) stop('表の質問の回答の番号が、回答の一覧にない。', todo);
if (result.種類 === '表にない質問') {
  // 回答は表の 1 行に書くので、改行のある回答は受け付けない
  if (!answer || /\n/.test(answer) || !String(result.質問 ?? '').trim()) stop('表にない質問の結果に、1 行の質問と回答がない。', todo);
  if (!quoteHolds(path.dirname(plan.検証計画書のパス), { ...result.根拠, パス: path.basename(plan.検証計画書のパス) })) stop('表にない質問の回答の根拠が、検証計画書の行にない。', todo);
}
let next = '5-1';
if (result.種類 === '表の質問' || result.種類 === '表にない質問') {
  if (situation.往復 >= 10) situation.止まりの外れ.push('回答の往復が 10 回に達した。');
  else {
    situation.往復 += 1;
    writeText(file('次の回答.md'), answer + '\n');
    next = result.種類 === '表の質問' ? '4-6' : '4-4';
  }
} else if (result.種類 === '答えられない質問') {
  situation.止まりの外れ.push('計画書から答えが決まらない質問で止まった(' + String(result.質問 ?? '').slice(0, 100) + ')。');
}
writeJson(file('回の状況.json'), situation);
print({ 次: next });
