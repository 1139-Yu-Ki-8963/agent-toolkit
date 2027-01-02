#!/usr/bin/env node
// 目的: 題材を戻して控えと突き合わせ、外の状態を調べ、流す前に置くコマンドを実行して、流す担当への最初のメッセージを作る
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json と 回.json、題材、控えの一覧、コピーしたskill、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json、references/ の、読み書きする JSON の形のファイルと 状態.つながり.json
// 書くもの: 題材(計画書のコマンドが書く)、<一時フォルダのパス>/最初のメッセージ.md と 回答の一覧.json と 回の開始の一覧.json と 回の状況.json、<検証用のフォルダ>/runs/<回の番号>/外の状態-前.json と 状態.json
// 終了コード: 0 は準備した。1 は中止(コマンドの失敗か、題材が控えと一致しないか、戻したあとの題材にコピーしたskillがない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { askPlan, assertPlain, compareBaseline, copiedDir, fillArgs, firstMessage, loadState, print, readJson, runCommand, runDir, runId, saveState, snapshot, stop, work, writeJson, writeText } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const stage = plan.段階.find((s) => s.キー === run.キー);
const dir = runDir(plan, run.番号);
const values = { 題材: plan.題材, 検証用のフォルダ: plan.検証用のフォルダ, 回のフォルダ: dir };
const todo = askPlan('章 5 と章 8 のコマンドを題材のフォルダで実行して直し、題材を初めの状態に戻す');
const execute = (argv, what) => {
  const filled = fillArgs(argv, values);
  const r = runCommand(filled, plan.題材);
  if (r.status !== 0) stop(what + 'が失敗した(終了コード ' + r.status + '、' + r.stderr.trim().split('\n')[0] + ')。', todo);
  return { コマンド: filled, 終了コード: r.status, 標準出力: r.stdout, 標準エラー: r.stderr };
};
execute(plan.戻すコマンド, '戻すコマンド');
const diffs = compareBaseline(plan);
if (diffs.length > 0) stop('戻したあとの題材が、初めの状態の控えと一致しない(' + diffs.slice(0, 5).join('、') + ')。', todo);
for (const s of plan.skills) {
  assertPlain(plan.題材, copiedDir(plan, s.名前));
  if (!fs.existsSync(path.join(copiedDir(plan, s.名前), 'SKILL.md'))) stop('戻すコマンドのあとに、コピーしたskill ' + s.名前 + ' がない。', askPlan('戻すコマンドが .claude/skills/ を対象の外にする'));
}
fs.mkdirSync(dir, { recursive: true });
if (plan.外の状態を調べるコマンド) writeJson(path.join(dir, '外の状態-前.json'), execute(plan.外の状態を調べるコマンド, '外の状態を調べるコマンド'));
if (stage.流す前のコマンド) execute(stage.流す前のコマンド, '流す前に置くコマンド');
writeJson(file('回の開始の一覧.json'), snapshot(plan.題材));
writeJson(file('回の状況.json'), { 往復: 0, 見分けの試行: 0, 判定の試行: 0, 直しの確かめの試行: 0, 直しの試行: 0, 止まりの外れ: [], 会話の記録のハッシュ: null });
writeText(file('最初のメッセージ.md'), firstMessage(stage));
writeJson(file('回答の一覧.json'), { 回答の一覧: stage.回答.map((r, i) => ({ 番号: i + 1, ...r })) });
const state = loadState(plan);
state.回.push({ ...runId(run), 有効: true, 結果: null, 外れ: [] });
saveState(plan, state);
print({ 回の番号: run.番号, 最初のメッセージのパス: file('最初のメッセージ.md'), 流す担当のモデル: plan.流す担当のモデル });
