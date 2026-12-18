#!/usr/bin/env node
// 目的: テストケースの JSON から、仮の件数、未決の件数、決めた仮の番号、仮ごとのテストケースの ID を数え、元ファイルのハッシュを一時フォルダに残す
// 引数: <テストケースの JSON のパス> <一時フォルダのパス>
// 読むもの: テストケースの JSON
// 書くもの: <一時フォルダ>/元のハッシュ.json(形は ../references/元のハッシュ.schema.json。書いた直後に確かめる)
// 終了コード: 0 正常、1 JSON が読めない、2 引数の誤り、4 未決の仮が 0 件

import { readFileSync, writeFileSync } from 'node:fs';
import { fail, readJson, sha256Hex, provisionalRows, isDecided, usingTestCases, checkFileShape } from './hash-provisional.mjs';

const [jsonPath, tmp] = process.argv.slice(2);
if (!jsonPath || !tmp) fail('引数が足りない', '<テストケースの JSON> <一時フォルダ> を渡す', 2);

const json = readJson(jsonPath);
writeFileSync(`${tmp}/元のハッシュ.json`, JSON.stringify({ '版': '1', '元のハッシュ': sha256Hex(readFileSync(jsonPath)) }, null, 2) + '\n');
checkFileShape('元のハッシュ', `${tmp}/元のハッシュ.json`);

const rows = provisionalRows(json);
const decided = rows.filter(isDecided).map((r) => r['番号']);
const undecided = rows.filter((r) => !isDecided(r));
const perCase = {};
for (const r of rows) perCase[String(r['番号'])] = usingTestCases(json, r['番号']).map((tc) => tc['ID']);

process.stdout.write(JSON.stringify({
  '工程': json['工程'],
  '仮の件数': rows.length,
  '未決の件数': undecided.length,
  '決めた仮の番号': decided,
  '仮ごとのテストケース': perCase,
}) + '\n');

if (undecided.length === 0) {
  fail('未決の仮が 0 件', '決める仮がないので、このスキルの作業は要らない', 4);
}
