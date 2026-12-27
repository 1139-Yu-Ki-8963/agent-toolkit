#!/usr/bin/env node
// 目的: 観点と資料の場所.json の観点が、観点表の行と、件数と、1 件ずつの領域、工程成果物、構成要素の名前で一致するかを確かめる。
// 引数: --table "<観点表.md>" --json "<観点と資料の場所.json>"
// 読むもの: <観点表.md>、<観点と資料の場所.json>
// 書くもの: なし
// 終了コード: 0 は正常。1 は指摘あり。2 は呼び出しの誤り
'use strict';
const fs = require('fs');

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  return args;
}

function fail(message) {
  process.stderr.write(message + '\n');
  process.exit(2);
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    return fail('読めない: ' + file);
  }
}

function elementName(text) {
  const value = String(text);
  const at = value.indexOf(': ');
  return at < 0 ? value.trim() : value.slice(0, at).trim();
}

function tableRows(markdown) {
  const rows = [];
  let inside = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^## /.test(line)) {
      inside = line.trim() === '## 観点表';
      continue;
    }
    if (!inside || !line.startsWith('| ') || line.startsWith('| 領域 |')) continue;
    const cells = line.slice(1, line.endsWith('|') ? -1 : undefined).split('|').map((cell) => cell.trim());
    rows.push({ area: cells[0], deliverable: cells[1], element: elementName(cells[2]) });
  }
  return rows;
}

const args = readArgs(process.argv.slice(2));
if (!args.table || !args.json) fail('使い方: node check-viewpoints.js --table <観点表.md> --json <観点と資料の場所.json>');
const expected = tableRows(readText(args.table));
if (expected.length === 0) fail('観点表の章の表の行がない: ' + args.table);
let actual;
try {
  actual = JSON.parse(readText(args.json));
} catch (error) {
  fail(args.json + ' を JSON として読めない');
}
if (!Array.isArray(actual)) fail(args.json + ' が配列でない');
const findings = [];
if (actual.length !== expected.length) findings.push('合わない: 観点の件数が ' + actual.length + ' 件で、観点表の行は ' + expected.length + ' 件');
const count = Math.min(actual.length, expected.length);
for (let i = 0; i < count; i += 1) {
  const row = expected[i];
  const item = actual[i] || {};
  const name = elementName(item.element || '');
  if (item.area !== row.area) findings.push('合わない: ' + (i + 1) + ' 件目の領域が「' + item.area + '」で、観点表は「' + row.area + '」');
  if (item.deliverable !== row.deliverable) findings.push('合わない: ' + (i + 1) + ' 件目の工程成果物が「' + item.deliverable + '」で、観点表は「' + row.deliverable + '」');
  if (name !== row.element) findings.push('合わない: ' + (i + 1) + ' 件目の構成要素の名前が「' + name + '」で、観点表は「' + row.element + '」');
}
if (findings.length > 0) {
  process.stdout.write(findings.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('合う: 観点 ' + actual.length + ' 件が、観点表の行と、件数と、領域、工程成果物、構成要素の名前で一致する\n');
