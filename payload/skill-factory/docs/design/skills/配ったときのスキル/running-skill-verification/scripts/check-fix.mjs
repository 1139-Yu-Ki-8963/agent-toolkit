#!/usr/bin/env node
// 目的: 外れの原因と直しの案の形を確かめ、直しを写しに当てて前の回の出力で確かめ、直しの判定者への指示文を作る
// 引数: "<一時フォルダのパス>/直しの結果.json"
// 読むもの: <一時フォルダのパス>/直しの結果.json と 外れの一覧.json と 直す先の一覧.json と 計画.json と 回.json と 回の状況.json、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json、検証計画書、コピーしたskill、回のフォルダ、題材(検証計画書の直しがあるとき)、references/ の 直しの判定者への指示.md と、読み書きする JSON の形のファイルと、直しの結果 と 状態 のつながりの一覧
// 書くもの: <一時フォルダのパス>/確かめ/、直しの判定者への指示文.md、回の状況.json、<検証用のフォルダ>/状態.json(決まりの直しの案と、直しをやめる理由)。前の直しの案への 直しの判定-<番号>.json は消す
// 終了コード: 0 は次の step を出した(通った、直せる直しがない)。1 は直しの結果が確かめに外れた(直す箇所を標準エラーに出す)。2 は引数の誤り。5 は中止(原因が決まらないか、3 回続けて外れた)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFix, fixProblems, giveUp } from './fix.mjs';
import { forbidden } from './prompt.mjs';
import { addItem, copiedDir, fillInstruction, linkProblems, loadState, print, readJson, REDO_LIMIT, redo, runDir, saveState, shapeProblems, stop, stopCode, usage, work, writeJson, writeText } from './plan.mjs';

stopCode.値 = 5;
const resultPath = process.argv[2];
if (!resultPath) usage('直しの結果.json のパスを引数に渡してください。');
const { plan, tmp, file } = work(path.dirname(resultPath));
const run = readJson(file('回.json'));
const state = loadState(plan);
const entry = state.回.find((r) => r.番号 === run.番号);
// 直すのは 2 回までとし、3 回目の外れで中止する
function missed(problems) {
  const situation = readJson(file('回の状況.json'));
  situation.直しの確かめの試行 += 1;
  writeJson(file('回の状況.json'), situation);
  if (situation.直しの確かめの試行 > REDO_LIMIT) stop('直しの結果が 3 回続けて確かめに外れた(' + problems.join(' ') + ')。', '回のフォルダ ' + runDir(plan, run.番号) + ' の記録で外れの行を確かめてから、もう一度依頼する。');
  redo(problems);
}
const shape = shapeProblems(resultPath);
if (shape.length > 0) missed(shape);
const fix = readJson(resultPath);
const unknown = fix.外れ.filter((r) => r.原因 === '決まらない').map((r) => r.番号);
if (unknown.length > 0) stop('番号 ' + unknown.join('、') + ' の外れの原因が決まらない。', '回のフォルダ ' + runDir(plan, run.番号) + ' の記録で外れの原因を確かめ、コピーしたskillか検証計画書を書いた AI に直しを頼んでから、もう一度依頼する。');
const loose = [...linkProblems(resultPath, { 番号: tmp, 引用: tmp }), ...fixProblems(plan, run, entry, fix)];
if (loose.length > 0) missed(loose);

const leaked = fix.決まりの直しの案.flatMap((t, i) => {
  const words = forbidden(plan, t);
  return words.length > 0 ? ['/決まりの直しの案/' + i + ': 案件の情報かパスを含む語 ' + words.join('、') + ' を除いた文にする。'] : [];
});
if (leaked.length === 0) for (const t of fix.決まりの直しの案) state.決まりの直しの案 = addItem('文', state.決まりの直しの案, t);
if (fix.直し.length === 0 && leaked.length === 0) {
  giveUp(state, '直す先がコピーしたskillと検証計画書にない外れが残った。');
  saveState(plan, state);
  print({ 次: '3-1', 結果: '直せる直しがない' });
  process.exit(0);
}
const problems = checkFix(plan, run, entry, fix, tmp);
problems.push(...leaked);
if (problems.length > 0) missed(problems);
// 確かめに外れた直しの案の決まりの案を残さないように、通ったあとに書く
saveState(plan, state);
// 判定者に合わないとされて戻ったときに、確かめの回数を初めから数える
writeJson(file('回の状況.json'), { ...readJson(file('回の状況.json')), 直しの確かめの試行: 0 });
// 前の直しの案への判定が、次の案の票に混ざらないように消す
for (const name of fs.readdirSync(tmp)) if (/^直しの判定-\d+\.json$/.test(name)) fs.rmSync(file(name));
const reference = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '直しの判定者への指示.md');
writeText(file('直しの判定者への指示文.md'), fillInstruction(reference, {
  直しの案のパス: resultPath,
  回のフォルダ: runDir(plan, run.番号),
  コピーしたskillのフォルダの一覧: run.skill.map((n) => copiedDir(plan, n)).join('、'),
}));
print({ 次: '6-2', 結果: '通った', 指示文のパス: file('直しの判定者への指示文.md') });
