#!/usr/bin/env node
// 目的: 回の合否を決め、採点の記録と状態を書き、回の結果の表示を標準出力に出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json と 回.json と 回の状況.json と 判定の結果.json と 機械の採点.json、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json、コピーしたskillのファイルの一覧、references/ の、読み書きする JSON の形のファイルと、採点 と 状態 のつながりの一覧
// 書くもの: <検証用のフォルダ>/runs/<回の番号>/採点.json、<検証用のフォルダ>/状態.json、<一時フォルダのパス>/外れの一覧.json と 直す先の一覧.json
// 終了コード: 0 は書いた(外れがあるときも)。1 は中止。2 は引数の誤り
import path from 'node:path';
import { answerList, conditionId, copiedDir, itemList, listFiles, loadState, missId, note, readJson, requiredRuns, runDir, saveState, savedLines, stageResult, work, writeJson, writeJsonIfChanged } from './plan.mjs';
import { runResultText } from './report.mjs';

const { plan, tmp, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const situation = readJson(file('回の状況.json'));
const judged = readJson(file('判定の結果.json'));
const dir = runDir(plan, run.番号);
const machine = readJson(file('機械の採点.json'));
const rowOf = (c) => (c.決まり方 === '機械' ? machine : judged).条件.find((r) => r.番号 === c.番号);
const conditions = plan.条件.filter((c) => c.キー === run.キー);
const stage = plan.段階.find((s) => s.キー === run.キー);
const state = loadState(plan);
const entry = state.回.find((r) => r.番号 === run.番号);
const results = Object.fromEntries(conditions.map((c) => [c.番号, c.決まり方 === '機械' ? rowOf(c).合否 : rowOf(c).答え]));
entry.結果 = { 条件: answerList(run.番号, results), 止まりの外れ: itemList('文', situation.止まりの外れ) };
const verdict = stageResult(plan, state, stage);
const missing = [
  ...situation.止まりの外れ.map((t) => ({ 番号: '止まり', 内容: t })),
  ...conditions.filter((c) => results[c.番号] !== 'はい' && (c.決まり方 === '機械' || verdict === '外れ')).map((c) => ({ 番号: c.番号, 内容: c.期待値 })),
];
entry.外れ = missing.map((m) => missId(run.番号, m));
// 直しの結果の欄「番号」と「ファイル」は、この一覧から選ぶ
writeJson(file('外れの一覧.json'), { 外れの一覧: missing.map((m) => ({ ...missId(run.番号, m), 内容: m.内容 })) });
writeJson(file('直す先の一覧.json'), { 直す先の一覧: ['検証計画書', ...run.skill.flatMap((n) => listFiles(copiedDir(plan, n), (rel) => rel === '.tools').map((rel) => n + '/' + rel))] });

const record = path.join(dir, '採点.json');
// 期待値と合否の条件の文は検証計画書が持つので、番号だけを書く
note(record, writeJsonIfChanged(record, {
  回の識別: entry.識別,
  条件: conditions.map((c) => ({ 識別: conditionId(run.番号, c.番号), 番号: c.番号, 合否: results[c.番号], 根拠: c.決まり方 === '機械' ? rowOf(c).根拠 : '判定者の票: ' + rowOf(c).票.join('、') })),
  外れ: entry.外れ,
  手順と違う動き: itemList('文', judged.手順と違う動き),
}, { 番号: tmp }, { 検証用のフォルダ: plan.検証用のフォルダ }));
// 状態の外れの番号は 採点.json の番号を指すので、採点.json のあとに書く
saveState(plan, state);
process.stdout.write(runResultText(run, { 合否: verdict, 外れ: missing, 手順と違う動き: judged.手順と違う動き, 流す回数: requiredRuns(plan, stage) }, savedLines('- ')));
