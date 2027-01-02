#!/usr/bin/env node
// 目的: 検証計画書を読み、流す前の前提(作業フォルダ、コピーしたskill、元のスキルとの一致、題材と控えの一致)を確かめて、計画の内容を一時フォルダに書く
// 引数: "<作業フォルダ>" "<検証計画書のパス>" "<一時フォルダのパス>"
// 読むもの: 検証計画書、題材のファイル、控えの一覧、コピーしたskillと元のスキルのフォルダ、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json と 出力の一覧.json、references/ の 計画 と 状態 と 採点 と 出力の一覧 の形のファイルと 状態.つながり.json
// 書くもの: <一時フォルダのパス>/計画.json、片付けまで終えた <検証用のフォルダ>/状態.json の名前の変更、識別を持たない前の版の 状態.json への識別と番号の追加、前の版の状態を移すときの <検証用のフォルダ>/runs/<回の番号>/採点.json と 出力の一覧.json
// 終了コード: 0 は前提が合う。1 は中止(扱えない計画書か、前提が合わない。雛形の章か欄がないときは、その名前を標準エラーに出す)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { copyProblems } from './fix.mjs';
import { askPlan, assertPlain, compareBaseline, copiedDir, emptyState, isInside, loadPlan, loadState, print, renamed, stateFile, stop, usage, writeJson } from './plan.mjs';

const [workDir, planFile, tmp] = process.argv.slice(2);
if (!workDir || !planFile || !tmp || !fs.existsSync(tmp)) usage('node scripts/read-plan.mjs "<作業フォルダ>" "<検証計画書のパス>" "<一時フォルダのパス>" の形で実行してください。');
const real = (p) => (fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p));
const fail = (reason, todo) => stop(reason, todo);
let plan;
try {
  plan = loadPlan(planFile);
} catch (e) {
  fail('検証計画書が、検証計画の雛形の章と欄の形でない。' + e.message, askPlan('検証計画の雛形の章と欄がそろう'));
}
if (!fs.existsSync(plan.題材) || real(workDir) !== real(plan.題材)) fail('作業フォルダ ' + real(workDir) + ' が、検証計画書の題材 ' + plan.題材 + ' でない。', '題材のフォルダでセッションを開いて、もう一度依頼する。');
plan.題材 = real(plan.題材);
plan.検証用のフォルダ = real(plan.検証用のフォルダ);
plan.検証計画書のパス = real(planFile);
for (const [what, target] of [['検証用のフォルダ', plan.検証用のフォルダ], ['検証計画書', plan.検証計画書のパス]]) {
  if (target === plan.題材 || isInside(plan.題材, target)) fail(what + ' が題材のフォルダの中にある(' + target + ')。', what + 'を題材の外に置いてから、もう一度依頼する。');
}
for (const skill of plan.skills) {
  const dir = copiedDir(plan, skill.名前);
  try {
    assertPlain(plan.題材, dir);
  } catch (e) {
    fail('コピーしたskillの置き場を使えない。' + e.message, 'コピーしたskillを、シンボリックリンクでない実体のフォルダとして題材に置いてから、もう一度依頼する。');
  }
  if (!fs.existsSync(path.join(dir, 'SKILL.md'))) fail('コピーしたskillが ' + dir + ' にない。', '元のスキルをこのフォルダに写してから、もう一度依頼する。');
  const origin = real(skill.元の置き場);
  if (!fs.existsSync(path.join(origin, 'SKILL.md'))) fail('元のスキルが ' + origin + ' にない。', askPlan('章 5 の元のスキルの置き場を直す'));
  if (origin === plan.題材 || isInside(plan.題材, origin)) fail('元のスキルが題材のフォルダの中にある(' + origin + ')。', '元のスキルは題材の外に置いてから、もう一度依頼する。');
  skill.元の置き場 = origin;
}
if (plan.コピーの置き場.some((p) => !plan.skills.some((s) => real(p) === copiedDir(plan, s.名前)))) fail('検証計画書のコピーしたskillの置き場が、題材の .claude/skills/<元のスキルの名前>/ でない。', askPlan('章 5 のコピーしたskillの行を直す'));
let diffs;
try {
  diffs = compareBaseline(plan);
} catch (e) {
  fail('初めの状態の控えを読めない。' + e.message, askPlan('章 5 の控えの一覧のパスとその中身を直す'));
}
if (diffs.length > 0) fail('題材が初めの状態の控えと一致しない(' + diffs.slice(0, 5).join('、') + (diffs.length > 5 ? ' ほか ' + (diffs.length - 5) + ' 件' : '') + ')。', '章 5 の戻すコマンドで題材を初めの状態に戻してから、もう一度依頼する。');
const state = loadState(plan);
// 終えた検証の直しは、今回のコピーに当たっていないので数えない
const changed = plan.skills.flatMap((s) => copyProblems(plan, state.完了 ? emptyState() : state, s, copiedDir(plan, s.名前)));
if (changed.length > 0) fail('コピーしたskillが、元のスキルに記録した直しだけを当てた中身と違う(' + changed.slice(0, 5).join('、') + (changed.length > 5 ? ' ほか ' + (changed.length - 5) + ' 件' : '') + ')。', '元のスキルをコピーし直し、続きの検証でないときは検証用のフォルダの 状態.json の名前を変えてから、もう一度依頼する。');
// 片付けまで終えた検証の状態が残っていれば、名前を変えて残し、今回の検証は初めから数える
if (state.完了) {
  let n = 1;
  while (fs.existsSync(path.join(plan.検証用のフォルダ, '状態-' + n + '.json'))) n++;
  const kept = path.join(plan.検証用のフォルダ, '状態-' + n + '.json');
  fs.renameSync(stateFile(plan), kept);
  renamed(stateFile(plan), kept);
}
writeJson(path.join(tmp, '計画.json'), plan);
print({ 検証用のフォルダ: plan.検証用のフォルダ, 題材: plan.題材, 流す担当のモデル: plan.流す担当のモデル, 段階の数: plan.段階.length });
