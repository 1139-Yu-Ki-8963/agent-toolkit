#!/usr/bin/env node
// 目的: 検査の前に残した入力のハッシュと比べて、設計の文書と仕様のトレーサビリティのフォルダのファイルが書き換わっていないか、増えても減ってもいないかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/今の記載.json の入力の場所と入力のハッシュ、その場所のファイル
// 書くもの: なし
// 終了コード: 0 は同じ。1 は書き換わったか増減した。2 は引数の誤り
import fs from 'node:fs';
import { fail, readJson, listFiles, sha256File } from './ledger-common.mjs';

const [tmp] = process.argv.slice(2);
if (process.argv.length !== 3 || !tmp) fail('引数が足りない', 'node scripts/check-inputs-unchanged.mjs "<一時フォルダのパス>" の形で実行する', 2);
const cur = readJson(`${tmp}/今の記載.json`);
const before = new Map(cur.入力のハッシュ.map((h) => [h.パス, h.ハッシュ]));
const now = new Set(cur.入力の場所.flatMap((p) => listFiles(p)));
const problems = [];
for (const [p, h] of before) {
  if (!fs.existsSync(p)) problems.push(`${p} がなくなった`);
  else if (sha256File(p) !== h) problems.push(`${p} の中身が変わった`);
}
for (const p of now) if (!before.has(p)) problems.push(`${p} が増えた`);
if (problems.length) fail(`入力のファイルが検査の間に変わった(${problems.join(' / ')})`, '設計の文書と仕様のトレーサビリティのフォルダを書き換えたものがないかを確かめてから、もう一度実行する');
