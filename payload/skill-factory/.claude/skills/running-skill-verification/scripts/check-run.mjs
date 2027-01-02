#!/usr/bin/env node
// 目的: スクリプトが回のフォルダに書いた記録と写しがすべてあり、写しが題材のファイルと元の会話の記録と同じ中身かを確かめ、外れの有無で次の step を分ける
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json と 回.json と 回の状況.json と 外れの一覧.json、回のフォルダの 会話の記録.jsonl と 採点.json と 出力の一覧.json と 外の状態-前.json と 外の状態-後.json と 出力/、題材のファイル、<検証用のフォルダ>/状態.json、references/ の、読む JSON の形のファイル
// 書くもの: なし
// 終了コード: 0 は記録がそろい、外れがない。1 は中止(ないファイルか、元と違う写しがある)。2 は引数の誤り。5 は記録がそろい、外れがある
import fs from 'node:fs';
import path from 'node:path';
import { assertPlain, hashFile, loadState, print, readJson, runDir, stop, work } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const dir = runDir(plan, run.番号);
const todo = '検証用のフォルダに書けることと、題材をほかの作業が変えていないことを確かめてから、もう一度依頼する。';
const outside = plan.外の状態を調べるコマンド ? ['外の状態-前.json', '外の状態-後.json'] : [];
const lost = ['会話の記録.jsonl', '採点.json', '出力の一覧.json', ...outside].map((name) => path.join(dir, name)).filter((f) => !fs.existsSync(f));
if (lost.length > 0) stop('回の記録がない(確かめ: 書いたファイルがあるか): ' + lost.join('、') + '。', todo);
for (const name of outside) readJson(path.join(dir, name));
const scored = readJson(path.join(dir, '採点.json')).条件.map((c) => [c.識別, c.合否]);
const { 会話の記録のハッシュ: original } = readJson(file('回の状況.json'));
// 時間超過で元の会話の記録がないときは、ハッシュが null なので比べない
if (original && hashFile(path.join(dir, '会話の記録.jsonl')) !== original) stop('写した会話の記録が、元の記録と違う(確かめ: 書いた中身が元と同じか): ' + path.join(dir, '会話の記録.jsonl') + '。', todo);
const copies = readJson(path.join(dir, '出力の一覧.json')).書いたか変えたファイル.map((x) => x.パス);
const broken = copies.filter((rel) => {
  const copy = path.join(dir, '出力', rel);
  return !fs.existsSync(copy) || hashFile(copy) !== hashFile(assertPlain(plan.題材, rel));
});
if (broken.length > 0) stop('写したファイルがないか、題材のファイルと中身が違う(確かめ: 書いた中身が元と同じか): ' + broken.join('、') + '。', todo);
const answers = loadState(plan).回.find((r) => r.番号 === run.番号)?.結果?.条件.map((c) => [c.識別, c.答え]);
if (JSON.stringify(answers) !== JSON.stringify(scored)) stop('検証の状態の、回 ' + run.番号 + ' の結果が 採点.json と違う(確かめ: 書いた記録が同じか)。', todo);
const missed = readJson(file('外れの一覧.json')).外れの一覧.length;
print({ 写したファイルの数: copies.length, 外れの数: missed });
process.exit(missed > 0 ? 5 : 0);
