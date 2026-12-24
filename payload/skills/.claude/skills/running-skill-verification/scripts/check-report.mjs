#!/usr/bin/env node
// 目的: スクリプトが書いた検証の報告の HTML があり、中身が今の検証の状態から作る HTML と同じかを確かめる。--cleaned では、片付けが状態に記録され、題材に残るコピーがすべて報告にあり、直したコピーが、元のスキルと、状態に記録した直しの箇所だけ違うかも確かめる
// 引数: "<一時フォルダのパス>" [--cleaned](片付けのあとに付ける)
// 読むもの: <一時フォルダのパス>/計画.json、<検証用のフォルダ>/状態.json と 検証の報告.html と runs/ の下の 採点.json と 出力の一覧.json、assets/ の skill-output.css と skill-output-theme.js と 検証の報告の型.html、--cleaned では題材の .claude/skills/ の下の対象のskillのフォルダと、<検証用のフォルダ>/直したコピー/ と元のスキルのファイル、references/ の、読む JSON の形のファイル
// 書くもの: なし
// 終了コード: 0 は同じ。1 は中止(HTML がないか、中身が違うか、直したコピーに記録した直しでない違いがあるか、片付けの記録が題材と違う)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { copyProblems } from './fix.mjs';
import { copiedDir, loadState, print, runRecords, stop, work } from './plan.mjs';
import { readCss, renderReport } from './report.mjs';

const { plan } = work(process.argv[2]);
const state = loadState(plan);
const report = path.join(plan.検証用のフォルダ, '検証の報告.html');
const todo = '検証用のフォルダに書けることを確かめてから、もう一度依頼する。';
if (!fs.existsSync(report)) stop(report + ' がない(確かめ: 書いたファイルがあるか)。', todo);
if (fs.readFileSync(report, 'utf8') !== renderReport(plan, state, readCss(), runRecords(plan, state))) stop(report + ' の中身が、検証の状態と違う(確かめ: 書いた中身が作った中身と同じか)。', todo);
if (process.argv[3] === '--cleaned') {
  const left = plan.skills.map((s) => copiedDir(plan, s.名前)).filter((d) => fs.existsSync(d) && !state.残ったコピー.some((x) => x.パス === d));
  if (!state.完了 || left.length > 0) stop('片付けの記録が題材と違う(' + (left.join('、') || '片付けが終わっていない') + ')。', '題材に残ったコピーしたskillのフォルダを確かめてから、もう一度依頼する。');
  // 同じ名前の写しがあるときは、最後の番号の写しが、今回の写しになる
  const root = path.join(plan.検証用のフォルダ, '直したコピー');
  const latest = (name) => { let n = 1; while (fs.existsSync(path.join(root, name + '-' + (n + 1)))) n++; return path.join(root, n === 1 ? name : name + '-' + n); };
  const changed = plan.skills.flatMap((s) => copyProblems(plan, state, s, latest(s.名前)));
  if (changed.length > 0) stop('直したコピーが、元のスキルに記録した直しだけを当てた中身と違う(確かめ: 直した箇所だけが違うか): ' + changed.slice(0, 5).join('、') + '。', '直したコピーのファイルを元のスキルと比べ、直しの記録にない変更を確かめてください。検証の報告は書き終えています。');
}
print({ 検証の報告のパス: report, 最後の回の番号: Math.max(0, ...state.回.map((r) => r.番号)) });
