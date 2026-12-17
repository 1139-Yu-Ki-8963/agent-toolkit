#!/usr/bin/env node
// 目的: 直しの判定の多数を数えて直したあとの中身を作り、書いたあとに一致を確かめて、直しを状態に記録する
// 引数: "<一時フォルダのパス>" [--verify]
// 読むもの: <一時フォルダのパス>/直しの結果.json と 直しの判定-<番号>.json と 計画.json と 回.json と 回の状況.json、検証計画書、コピーしたskill
// 書くもの: <一時フォルダのパス>/書く中身/ と 書く一覧.json と 回の状況.json。--verify では <検証用のフォルダ>/状態.json と <一時フォルダのパス>/計画.json
// 終了コード: 0 は中身を作ったか、一致した。3 は判定が「合う」でない(直しの案を作り直す)。4 は割れた(判定者を 1 人追加する)。5 は直しをやめる。1 は中止。2 は引数の誤り
import fs from 'node:fs';
import { addRecord } from './edit-plan.mjs';
import { giveUp, newContents, PLAN_NAME, readFix } from './fix.mjs';
import { loadPlan, loadState, parsePlan, print, readJson, saveState, stop, usage, work, writeJson, writeText } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const state = loadState(plan);
const entry = state.回.find((r) => r.番号 === run.番号);
const todo = '直しの対象のファイルを確かめてから、もう一度依頼する。';

if (process.argv[3] === '--verify') {
  const list = readJson(file('書く一覧.json'));
  for (const item of list.書く一覧) if (fs.readFileSync(item.書くパス, 'utf8') !== fs.readFileSync(item.一時フォルダの中のパス, 'utf8')) stop(item.書くパス + ' の中身が、作った中身と違う。', todo);
  const fix = readJson(file('直しの結果.json'));
  const skills = [...new Set(fix.直し.filter((f) => f.ファイル !== PLAN_NAME).map((f) => f.ファイル.split('/')[0]))];
  state.直し.push({ 回: run.番号, 原因: fix.外れ.map((r) => ({ 番号: String(r.番号), 原因: r.原因 })), 直し: fix.直し.map((f) => ({ ファイル: f.ファイル, 前の文: f.前の文, 後の文: f.後の文, 理由: f.理由 })) });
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
const votes = names.map((name) => {
  try {
    // 判定者が JSON をコードブロックの印で囲んで返すことがあるので、前後の印を除く
    const data = JSON.parse(fs.readFileSync(file(name), 'utf8').replace(/^\s*\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60\s*$/g, ''));
    if (['合う', '合わない', '決まらない'].includes(data.合否)) return data;
  } catch {
    // 下の中止にまとめる
  }
  return stop('直しの判定者の返り値 ' + name + ' が決めた形と違う。', 'サブエージェントを起動できることを確かめてから、もう一度依頼する。');
});
const top = ['合う', '合わない', '決まらない'].find((v) => votes.filter((x) => x.合否 === v).length * 2 > votes.length);
if (!top && votes.length < 5) {
  print({ 結果: '割れた' });
  process.exit(4);
}
if (top !== '合う') {
  const situation = readJson(file('回の状況.json'));
  situation.直しの試行 += 1;
  writeJson(file('回の状況.json'), situation);
  for (const name of names) fs.rmSync(file(name));
  print({ 結果: '合わない', 理由: votes.map((v) => String(v.理由 ?? '')) });
  if (situation.直しの試行 < 3) process.exit(3);
  giveUp(state, '直しの案が 3 回続けて検証の規約に合わなかった。');
  saveState(plan, state);
  process.exit(5);
}
let items;
try {
  const fix = readFix(plan, run, entry, file('直しの結果.json'));
  const contents = newContents(plan, fix);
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
