#!/usr/bin/env node
// 目的: 合格したskillのコピーと元の差分を作るか、直しのプロンプトの理由の結果を確かめる
// 引数: "<一時フォルダのパス>" --diff か、"<一時フォルダのパス>/プロンプトの結果.json"
// 読むもの: <一時フォルダのパス>/計画.json と プロンプトの結果.json、<検証用のフォルダ>/状態.json、コピーしたskillと元のスキル、references/ の、読み書きする JSON の形のファイル。--diff なしでは、差分.json と プロンプトの試行.json と references/プロンプトの結果.つながり.json も読む
// 書くもの: <一時フォルダのパス>/差分.json と プロンプトの試行.json
// 終了コード: 0 は差分を作ったか、プロンプトの結果が確かめを通った。1 はプロンプトの結果が確かめに外れた(直す箇所を標準エラーに出す)。2 は引数の誤り。5 は中止(確かめが 3 回続けて外れた)
import fs from 'node:fs';
import path from 'node:path';
import { checkPrompt, diffSkills } from './prompt.mjs';
import { linkProblems, loadState, print, readJson, REDO_LIMIT, redo, shapeProblems, stop, stopCode, usage, work, writeJson } from './plan.mjs';

stopCode.値 = 5;
const [first, mode] = process.argv.slice(2);
if (!first || (mode !== undefined && mode !== '--diff')) usage('"<一時フォルダのパス>" --diff か、プロンプトの結果.json のパスを渡してください。');
const { plan, tmp, file } = work(mode ? first : path.dirname(first));
const diff = diffSkills(plan, loadState(plan));
if (mode) {
  writeJson(file('差分.json'), { 直し: diff });
  print({ 差分のパス: file('差分.json'), プロンプトを出すskill: [...new Set(diff.map((h) => h.skill))] });
  process.exit(0);
}
const shape = shapeProblems(first);
const problems = shape.length > 0 ? shape : [...linkProblems(first, { 番号: tmp }), ...checkPrompt(plan, diff, readJson(first))];
if (problems.length === 0) {
  print({ 次: '7-3' });
  process.exit(0);
}
const counter = file('プロンプトの試行.json');
const tries = (fs.existsSync(counter) ? readJson(counter).回数 : 0) + 1;
writeJson(counter, { 回数: tries });
if (tries > REDO_LIMIT) stop('直しのプロンプトの確かめが 3 回続けて外れた(' + problems.join(' ') + ')。', '検証用のフォルダの状態.json とコピーしたskillを確かめてから、もう一度依頼する。');
redo(problems);
