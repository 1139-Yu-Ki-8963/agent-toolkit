#!/usr/bin/env node
// 目的: 検証の報告の HTML を書き、元のスキルを直すプロンプトを標準出力に出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json と プロンプトの結果.json、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json と 出力の一覧.json、コピーしたskillと元のスキル、assets/ の skill-output.css と skill-output-theme.js と 検証の報告の型.html、references/ の、読む JSON の形のファイル
// 書くもの: <検証用のフォルダ>/検証の報告.html
// 終了コード: 0 は書いた。1 は中止(プロンプトの確かめが通らないか、書けない)。2 は引数の誤り
import path from 'node:path';
import { checkPrompt, diffSkills, promptText } from './prompt.mjs';
import { loadState, readJson, runRecords, savedLines, stop, work, writeIfChanged } from './plan.mjs';
import { readCss, renderReport } from './report.mjs';

const { plan, file } = work(process.argv[2]);
const state = loadState(plan);
const data = readJson(file('プロンプトの結果.json'));
const diff = diffSkills(plan, state);
const problems = checkPrompt(plan, diff, data);
if (problems.length > 0) stop('直しのプロンプトの確かめが通らない(' + problems.join(' ') + ')。', '検証用のフォルダの状態.json とコピーしたskillを確かめてから、もう一度依頼する。');
const report = path.join(plan.検証用のフォルダ, '検証の報告.html');
writeIfChanged(report, renderReport(plan, state, readCss(), runRecords(plan, state)));
// 決まりの直しの案は、外れの原因を決めた step で状態に残したものを出す
process.stdout.write(promptText(plan, diff, { ...data, 決まりの直しの案: state.決まりの直しの案.map((x) => x.文) }));
process.stdout.write(savedLines());
