#!/usr/bin/env node
// 目的: 直しの判定の多数を数えて直したあとの中身を作り、書いたあとに一致を確かめて、直しを状態に記録する
// 引数: "<一時フォルダのパス>" [--verify]
// 読むもの: <一時フォルダのパス>/直しの結果.json と 直しの判定-<番号>.json と 計画.json と 回.json と 回の状況.json、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json、検証計画書、コピーしたskill、references/ の、読み書きする JSON の形のファイルと 状態.つながり.json。--verify では、書く一覧.json と 直しの行.json と 書く中身/ も読む
// 書くもの: <一時フォルダのパス>/書く中身/ と 書く一覧.json と 直しの行.json と 回の状況.json、前後のコードブロックの印を除いた 直しの判定-<番号>.json(直しが 6 つの問いのどれかに合わないときは消す)、直しをやめるときは <検証用のフォルダ>/状態.json の止めた理由。--verify では <検証用のフォルダ>/状態.json と <一時フォルダのパス>/計画.json
// 終了コード: 0 は中身を作ったか、一致した。1 は中止。2 は引数の誤り。5 は直しが 6 つの問いのどれかに合わない(直しの案を作り直す)。6 は割れた(判定者を 1 人追加する)。7 は直しをやめる
import fs from 'node:fs';
import { addRecord } from './edit-plan.mjs';
import { giveUp, newContents, PLAN_NAME } from './fix.mjs';
import { fixId, judgeProblems, loadPlan, loadState, parsePlan, print, readJson, REDO_LIMIT, saveState, stop, usage, work, writeJson, writeText } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const state = loadState(plan);
const todo = '直しの対象のファイルを確かめてから、もう一度依頼する。';

if (process.argv[3] === '--verify') {
  const list = readJson(file('書く一覧.json'));
  for (const item of list.書く一覧) if (fs.readFileSync(item.書くパス, 'utf8') !== fs.readFileSync(item.一時フォルダの中のパス, 'utf8')) stop(item.書くパス + ' の中身が、作った中身と違う。', todo);
  const fix = readJson(file('直しの結果.json'));
  const skills = [...new Set(fix.直し.filter((f) => f.ファイル !== PLAN_NAME).map((f) => f.ファイル.split('/')[0]))];
  const lineOf = (d) => readJson(file('直しの行.json')).find((r) => r.ファイル === d.ファイル && r.前の文 === d.前の文).行;
  state.直し.push(fixId(plan, { 回: run.番号, 原因: fix.外れ, 直し: fix.直し }, state.直し.length, lineOf, state.回.find((r) => r.番号 === run.番号).外れ));
  // 直しに関係する段階の回は、合否の数えから外して流し直す
  for (const r of state.回) if (r.skill.some((n) => skills.includes(n)) || r.キー === run.キー) r.有効 = false;
  saveState(plan, state);
  writeJson(file('計画.json'), { ...plan, ...loadPlan(plan.検証計画書のパス), 題材: plan.題材, 検証用のフォルダ: plan.検証用のフォルダ, skills: plan.skills });
  print({ 次: '3-1' });
  process.exit(0);
}

// 判定者の返り値は、番号を付けたファイル名だけを数える
const names = fs.readdirSync(file('.')).filter((n) => /^直しの判定-\d+\.json$/.test(n));
if (names.length < 2) usage('直しの判定-1.json と 直しの判定-2.json を一時フォルダに書いてから実行してください。');
// 直しの判定者への指示.md の問いの数
const QUESTIONS = [1, 2, 3, 4, 5, 6];
const votes = names.map((name) => {
  const problems = judgeProblems(file(name));
  const rows = problems.length === 0 ? readJson(file(name)).答え : [];
  if (problems.length === 0) for (const n of QUESTIONS) if (!rows.some((r) => r.番号 === n)) problems.push('問い ' + n + ' の答えがない。');
  if (problems.length > 0) stop('直しの判定者の返り値 ' + name + ' が決めた形と違う(' + problems.join(' ') + ')。', file(name) + ' の、理由の行が指す欄を確かめてから、もう一度依頼する。');
  return rows;
});
// 問いごとの多数の答え。割れた問いは null とする
const tops = QUESTIONS.map((n) => ['はい', 'いいえ', '決まらない'].find((v) => votes.filter((rows) => rows.find((r) => r.番号 === n).答え === v).length * 2 > votes.length) ?? null);
const failed = tops.some((v) => v !== null && v !== 'はい');
if (!failed && tops.includes(null) && votes.length < 5) {
  print({ 結果: '割れた' });
  process.exit(6);
}
if (failed || tops.includes(null)) {
  const situation = readJson(file('回の状況.json'));
  situation.直しの試行 += 1;
  writeJson(file('回の状況.json'), situation);
  for (const name of names) fs.rmSync(file(name));
  const over = situation.直しの試行 > REDO_LIMIT;
  if (over) {
    giveUp(state, '直しの案が 3 回続けて検証の規約に合わなかった。');
    saveState(plan, state);
  }
  print({ 結果: '合わない', 理由: votes.flat().filter((r) => tops[r.番号 - 1] !== 'はい' && r.答え !== 'はい').map((r) => '問い ' + r.番号 + ': ' + r.理由) });
  process.exit(over ? 7 : 5);
}
// 前の文が始まる行。前の直しで初めてできた文は、直す前のファイルにないので null とする
const lineIn = (text, quote) => (text.includes(quote) ? text.slice(0, text.indexOf(quote)).split('\n').length : null);
let items;
try {
  const fix = readJson(file('直しの結果.json'));
  const contents = newContents(plan, fix);
  // 書いたあとには前の文がないので、行は、書く前のファイルで数える
  writeJson(file('直しの行.json'), fix.直し.map((d) => ({ ファイル: d.ファイル, 前の文: d.前の文, 行: lineIn(contents.get(d.ファイル).前の中身, d.前の文) })));
  items = [...contents].map(([name, c], i) => {
    let text = c.中身;
    if (name === PLAN_NAME) {
      for (const f of fix.直し.filter((x) => x.ファイル === PLAN_NAME)) text = addRecord(text, '回 ' + run.番号 + ' の外れの直し', f.前の文, f.後の文, f.理由);
      parsePlan(text);
    }
    const staged = file('書く中身/' + (i + 1));
    writeText(staged, text);
    return { 書くパス: c.full, 一時フォルダの中のパス: staged };
  });
} catch (e) {
  stop('直したあとの中身を作れない(' + e.message + ')。', todo);
}
writeJson(file('書く一覧.json'), { 書く一覧: items });
print({ 書く一覧: items });
