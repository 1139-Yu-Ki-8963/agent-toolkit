#!/usr/bin/env node
// 目的: 未決で、使える決定にもない仮ごとに、使う人へ聞く材料を一時フォルダに書く
// 引数: <テストケースの JSON のパス> <一時フォルダのパス>
// 読むもの: テストケースの JSON、<一時フォルダ>/使える決定の一覧.json
// 書くもの: <一時フォルダ>/仮ごとの材料の一覧.json
// 終了コード: 0 材料が 1 件以上、1 読めない、2 引数の誤り、5 材料が 0 件(聞く仮なし。正常で、次の工程へ進む合図)

import { writeFileSync } from 'node:fs';
import { fail, readJson, provisionalRows, isDecided, usingTestCases } from './hash-provisional.mjs';

const [jsonPath, tmp] = process.argv.slice(2);
if (!jsonPath || !tmp) fail('引数が足りない', '<テストケースの JSON> <一時フォルダ> を渡す', 2);

const json = readJson(jsonPath);
const carried = readJson(`${tmp}/使える決定の一覧.json`);
const carriedNums = new Set((carried['使える決定'] || []).map((d) => d['仮の番号']));

const materials = provisionalRows(json)
  .filter((r) => !isDecided(r) && !carriedNums.has(r['番号']))
  .sort((a, b) => a['番号'] - b['番号'])
  .map((r) => ({
    '仮の番号': r['番号'],
    'テストベースのどこが読めなかったか': r['テストベースのどこが読めなかったか'],
    '仮に決めた中身': r['仮に決めた中身'],
    '確かめる相手': r['確かめる相手'],
    '使うテストケースの ID': usingTestCases(json, r['番号']).map((tc) => tc['ID']),
  }));

writeFileSync(`${tmp}/仮ごとの材料の一覧.json`, JSON.stringify({ '版': '1', '材料': materials }, null, 2) + '\n');
process.stdout.write(JSON.stringify({ '件数': materials.length }) + '\n');
if (materials.length === 0) process.exit(5);
