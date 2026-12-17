#!/usr/bin/env node
// 目的: 判定者の返り値を読み、条件ごとの多数の判定を数える
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/判定-<番号>.json と 回.json と 計画.json、回のフォルダの根拠のファイル
// 書くもの: <一時フォルダのパス>/判定の結果.json
// 終了コード: 0 は多数が決まった。3 は割れた(判定者を 1 人追加する)。1 は中止(返り値の形が違う)。2 は引数の誤り
import fs from 'node:fs';
import { print, quoteHolds, readJson, runDir, stop, usage, work, writeJson } from './plan.mjs';

const { plan, file } = work(process.argv[2]);
const run = readJson(file('回.json'));
const dir = runDir(plan, run.番号);
// 判定者の返り値を、番号の順に読む
const names = fs.readdirSync(file('.')).filter((n) => /^判定-\d+\.json$/.test(n)).sort();
if (names.length < 2) usage('判定-1.json と 判定-2.json を一時フォルダに書いてから実行してください。');
const asks = plan.条件.filter((x) => x.キー === run.キー && x.決まり方 === 'AI の判断');
const bad = (name) => stop('判定者の返り値 ' + name + ' が決めた形と違う。', 'サブエージェントを起動できることを確かめてから、もう一度依頼する。');
const judges = names.map((name) => {
  let data;
  try {
    // 判定者が JSON をコードブロックの印で囲んで返すことがあるので、前後の印を除く
    data = JSON.parse(fs.readFileSync(file(name), 'utf8').replace(/^\s*\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60\s*$/g, ''));
  } catch {
    bad(name);
  }
  if (!Array.isArray(data?.判定) || !Array.isArray(data?.手順と違う動き)) bad(name);
  for (const c of asks) {
    const row = data.判定.find((r) => String(r.番号) === c.番号);
    if (!row || !['はい', 'いいえ', '決まらない'].includes(row.答え)) bad(name);
  }
  return data;
});
const answers = {};
let split = false;
for (const c of asks) {
  // 根拠の行が引用の文字を持たない「はい」「いいえ」は、「決まらない」として数える
  const votes = judges.map((j) => {
    const row = j.判定.find((r) => String(r.番号) === c.番号);
    return row.答え !== '決まらない' && quoteHolds(dir, row.根拠) ? row.答え : '決まらない';
  });
  const top = ['はい', 'いいえ', '決まらない'].find((v) => votes.filter((x) => x === v).length * 2 > votes.length);
  if (!top) split = true;
  answers[c.番号] = { 答え: top ?? '決まらない', 票: votes };
}
if (split && judges.length < 5) {
  print({ 結果: '割れた', 判定者の数: judges.length });
  process.exit(3);
}
writeJson(file('判定の結果.json'), { 条件: answers, 手順と違う動き: [...new Set(judges.flatMap((j) => j.手順と違う動き.map(String)))] });
print({ 結果: '決まった', 判定者の数: judges.length });
