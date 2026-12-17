#!/usr/bin/env node
// 目的: 回の合否を決め、採点の記録と状態を書き、回の結果の表示を標準出力に出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json と 回.json と 回の状況.json と 判定の結果.json、assets/採点の型.md、回のフォルダの 機械の採点.json、<検証用のフォルダ>/状態.json
// 書くもの: <検証用のフォルダ>/runs/<回の番号>/採点.md、<検証用のフォルダ>/状態.json、<一時フォルダのパス>/外れの一覧.json と 直す先の一覧.json
// 終了コード: 0 は外れがない。3 は外れがある。1 は中止。2 は引数の誤り
import path from 'node:path';
import { fillTemplate } from './report.mjs';
import { copiedDir, listFiles, loadState, readJson, requiredRuns, runDir, saveState, stageResult, work, writeIfChanged, writeJson } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const situation = readJson(file('回の状況.json'));
const judged = readJson(file('判定の結果.json'));
const dir = runDir(plan, run.番号);
const machine = readJson(path.join(dir, '機械の採点.json'));
const conditions = plan.条件.filter((c) => c.キー === run.キー);
const stage = plan.段階.find((s) => s.キー === run.キー);
const state = loadState(plan);
const entry = state.回.find((r) => r.番号 === run.番号);
const results = Object.fromEntries(conditions.map((c) => [c.番号, c.決まり方 === '機械' ? machine[c.番号].合否 : judged.条件[c.番号].答え]));
entry.結果 = { 条件: results, 止まりの外れ: situation.止まりの外れ };
const verdict = stageResult(plan, state, stage);
entry.外れ = [
  ...situation.止まりの外れ.map((t) => ({ 番号: '止まり', 内容: t })),
  ...conditions.filter((c) => results[c.番号] !== 'はい' && (c.決まり方 === '機械' || verdict === '外れ')).map((c) => ({ 番号: c.番号, 内容: c.期待値 })),
];
entry.手順と違う動き = judged.手順と違う動き;
entry.根拠 = Object.fromEntries(conditions.map((c) => [c.番号, c.決まり方 === '機械' ? machine[c.番号].根拠 : '判定者の票: ' + judged.条件[c.番号].票.join('、')]));
saveState(plan, state);
// 直しの結果の欄「番号」と「ファイル」は、この一覧から選ぶ
writeJson(file('外れの一覧.json'), entry.外れ);
writeJson(file('直す先の一覧.json'), ['検証計画書', ...run.skill.flatMap((n) => listFiles(copiedDir(plan, n), (rel) => rel === '.tools').map((rel) => n + '/' + rel))]);

const missed = entry.外れ.length > 0;
const list = (items) => items.join('、') || 'なし';
const misses = list(entry.外れ.map((m) => '番号 ' + m.番号 + ' ' + m.内容));
const next = missed ? '外れの原因を決めて直す' : verdict === '合格' ? '次の段階を流す' : '同じ段階をもう一度流す(' + requiredRuns(plan, stage) + ' 回のうちの残り)';
const record = path.join(dir, '採点.md');
const wrote = writeIfChanged(record, fillTemplate('採点の型.md', {
  回の番号: run.番号,
  // 根拠は 1 行の項目に入れるので、改行を空白にする
  条件の節: conditions.map((c) => ['## 番号 ' + c.番号, '', '- 期待値: ' + c.期待値, '- 合否の条件: ' + c.合否の条件, '- 合否: ' + results[c.番号], '- 根拠: ' + String(entry.根拠[c.番号]).replace(/\n/g, ' '), ''].join('\n')).join('\n'),
  外れ: misses,
  違う動き: judged.手順と違う動き.length ? judged.手順と違う動き.map((t) => '- ' + t).join('\n') : '- なし',
}));
process.stdout.write([
  '回の結果',
  '- 段階: ' + run.段階 + '(' + run.skill.join('、') + ')、回 ' + run.番号,
  '- 範囲: ' + run.範囲,
  '- 結果: ' + (missed ? '外れ' : verdict === '合格' ? '合格' : 'この回は外れなし'),
  '- 外れ: ' + misses,
  '- 手順と違う動き: ' + list(entry.手順と違う動き),
  '- 次にすること: ' + next,
  ...(wrote ? [] : ['- 変更なし: ' + record]),
  '',
].join('\n'));
process.exit(missed ? 3 : 0);
