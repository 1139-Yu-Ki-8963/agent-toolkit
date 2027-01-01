#!/usr/bin/env node
// 目的: 表にない質問の回答の行と直しの記録を追加した検証計画書の中身を作り、書いたあとに一致を確かめる
// 引数: "<一時フォルダのパス>" [--verify]
// 読むもの: <一時フォルダのパス>/計画.json と 回.json と 見分けの結果.json、検証計画書、references/ の、読み書きする JSON の形のファイル。--verify では 書く中身/検証計画書.md も読む
// 書くもの: <一時フォルダのパス>/書く中身/検証計画書.md と 書く一覧.json。--verify では 計画.json と 回答の一覧.json。検証計画書は書かない
// 終了コード: 0 は作ったか、一致した。1 は中止(作れないか、書いた中身が違う)。2 は引数の誤り
import fs from 'node:fs';
import { addRecord, addRow } from './edit-plan.mjs';
import { loadPlan, parsePlan, print, readJson, stop, work, writeJson, writeText } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const staged = file('書く中身/検証計画書.md');
const todo = '検証計画書 ' + plan.検証計画書のパス + ' に書けることを確かめてから、もう一度依頼する。';
if (process.argv[3] === '--verify') {
  if (fs.readFileSync(plan.検証計画書のパス, 'utf8') !== fs.readFileSync(staged, 'utf8')) stop('書いた検証計画書が、作った中身と違う。', todo);
  const next = { ...plan, ...loadPlan(plan.検証計画書のパス), 題材: plan.題材, 検証用のフォルダ: plan.検証用のフォルダ, skills: plan.skills };
  writeJson(file('計画.json'), next);
  // 追加した質問をもう一度聞かれたときに、番号で選べるようにする
  const stage = next.段階.find((s) => s.キー === readJson(file('回.json')).キー);
  writeJson(file('回答の一覧.json'), { 回答の一覧: stage.回答.map((r, i) => ({ 番号: i + 1, ...r })) });
  print({ 次: '4-7' });
  process.exit(0);
}
const run = readJson(file('回.json'));
const result = readJson(file('見分けの結果.json'));
let text = fs.readFileSync(plan.検証計画書のパス, 'utf8');
text = addRow(text, run.キー, [result.質問, result.回答]);
text = addRecord(text, '章 11 の段階 ' + run.段階 + ' の回答の表', 'なし', result.質問 + ': ' + result.回答, '表にない質問に、計画書から決まる回答を追加した');
try {
  parsePlan(text);
} catch (e) {
  stop('回答の行を追加した検証計画書が読めない(' + e.message + ')。', todo);
}
writeText(staged, text);
const list = { 書く一覧: [{ 書くパス: plan.検証計画書のパス, 一時フォルダの中のパス: staged }] };
writeJson(file('書く一覧.json'), list);
print(list);
