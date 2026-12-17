#!/usr/bin/env node
// 目的: 外れの原因と直しの案の形を確かめ、直しを写しに当てて前の回の出力で確かめ、直しの判定者への指示文を作る
// 引数: "<一時フォルダのパス>/直しの結果.json"
// 読むもの: <一時フォルダのパス>/直しの結果.json と 外れの一覧.json と 直す先の一覧.json と 計画.json と 回.json と 回の状況.json、検証計画書、コピーしたskill、回のフォルダ、references/直しの判定者への指示.md
// 書くもの: <一時フォルダのパス>/確かめ/、直しの判定者への指示文.md、回の状況.json、直せないときは <検証用のフォルダ>/状態.json
// 終了コード: 0 は次の step を出した(通った、直しの案を作り直す、直せる直しがない)。1 は中止(原因が決まらないか、結果の形が違う)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFix, giveUp, readFix } from './fix.mjs';
import { forbidden } from './prompt.mjs';
import { copiedDir, fillInstruction, loadState, print, readJson, runDir, saveState, stop, usage, work, writeJson, writeText } from './plan.mjs';

const resultPath = process.argv[2];
if (!resultPath) usage('直しの結果.json のパスを引数に渡してください。');
const { plan, tmp, file } = work(path.dirname(resultPath));
const run = readJson(file('回.json'));
const state = loadState(plan);
const entry = state.回.find((r) => r.番号 === run.番号);
let fix;
try {
  fix = readFix(plan, run, entry, resultPath);
  const misses = readJson(file('外れの一覧.json')).map((m) => m.番号);
  const targets = readJson(file('直す先の一覧.json'));
  if (fix.外れ.some((r) => !misses.includes(String(r.番号)))) throw new Error('欄「番号」が外れの一覧にない。');
  if (fix.直し.some((f) => !targets.includes(f.ファイル))) throw new Error('欄「ファイル」が直す先の一覧にない。');
} catch (e) {
  stop('外れの原因と直しの結果を使えない。' + e.message, '回のフォルダ ' + runDir(plan, run.番号) + ' の 採点.md を確かめて原因を直してから、もう一度依頼する。');
}
const leaked = forbidden(plan, fix.決まりの直しの案.join('\n'));
if (leaked.length > 0) fix.決まりの直しの案 = [];
state.決まりの直しの案 = [...new Set([...state.決まりの直しの案, ...fix.決まりの直しの案])];
if (fix.直し.length === 0 && leaked.length === 0) {
  giveUp(state, '直す先がコピーしたskillと検証計画書にない外れが残った。');
  saveState(plan, state);
  print({ 次: '3-1', 結果: '直せる直しがない' });
  process.exit(0);
}
saveState(plan, state);
const problems = checkFix(plan, run, entry, fix, tmp);
if (leaked.length > 0) problems.push('決まりの直しの案に、案件の情報かパスを含む語がある: ' + leaked.join('、'));
const situation = readJson(file('回の状況.json'));
if (problems.length > 0) {
  situation.直しの試行 += 1;
  writeJson(file('回の状況.json'), situation);
  process.stderr.write('直す箇所:\n' + problems.map((t) => '- ' + t).join('\n') + '\n');
  const retry = situation.直しの試行 < 3;
  if (!retry) {
    giveUp(state, '直しの案が 3 回続けて確かめを通らなかった。');
    saveState(plan, state);
  }
  print({ 次: retry ? '6-1' : '3-1', 結果: '確かめで外れた' });
  process.exit(0);
}
// 前の直しの案への判定が、次の案の票に混ざらないように消す
for (const name of fs.readdirSync(tmp)) if (/^直しの判定-\d+\.json$/.test(name)) fs.rmSync(file(name));
const reference = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '直しの判定者への指示.md');
writeText(file('直しの判定者への指示文.md'), fillInstruction(reference, {
  直しの案のパス: resultPath,
  回のフォルダ: runDir(plan, run.番号),
  コピーしたskillのフォルダの一覧: run.skill.map((n) => copiedDir(plan, n)).join('、'),
}));
print({ 次: '6-2', 結果: '通った', 指示文のパス: file('直しの判定者への指示文.md') });
