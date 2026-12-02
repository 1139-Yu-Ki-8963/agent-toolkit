#!/usr/bin/env node
// 結果の HTML の件数と基本設計の原文の欄が、一時フォルダの JSON と一致するかを確かめる。
// 使い方: node check-html.js --dir <一時フォルダ> --html <結果の HTML>
// 終了コード: 0 正常、1 合わない箇所がある、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const NOT_WRITTEN = '基本設計に書かれていない';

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

function readJson(dir, name) {
  try {
    const value = JSON.parse(readText(path.join(dir, name)));
    if (!Array.isArray(value)) fail(name + ' が配列でない');
    return value;
  } catch (error) {
    return fail(name + ' を JSON として読めない');
  }
}

function unescape(text) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function pre(row, name) {
  const found = row.match(new RegExp('<pre class="' + name + '">([\\s\\S]*?)</pre>'));
  return found ? unescape(found[1]) : null;
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.html) fail('使い方: node check-html.js --dir <一時フォルダ> --html <結果の HTML>');
const html = readText(args.html);
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const items = readJson(args.dir, '記載の一覧.json');
const findings = [];
const viewpointRows = html.match(/<tr class="viewpoint" [^>]*>/g) || [];
if (viewpointRows.length !== viewpoints.length) findings.push('合わない: 観点の行が ' + viewpointRows.length + ' 件で、観点と資料の場所.json は ' + viewpoints.length + ' 件');
const expectedNotWritten = viewpoints.filter((viewpoint) => !items.some((item) => String(item.viewpoint) === String(viewpoint.id))).length;
const actualNotWritten = viewpointRows.filter((row) => row.includes('data-result="' + NOT_WRITTEN + '"')).length;
if (actualNotWritten !== expectedNotWritten) findings.push('合わない: 「' + NOT_WRITTEN + '」の観点が ' + actualNotWritten + ' 件で、記載のない観点は ' + expectedNotWritten + ' 件');
const itemRows = new Map();
for (const found of html.matchAll(/<tr class="item" data-id="([^"]*)">([\s\S]*?)<\/tr>/g)) itemRows.set(unescape(found[1]), found[2]);
if (itemRows.size !== items.length) findings.push('合わない: 記載の行が ' + itemRows.size + ' 件で、記載の一覧.json は ' + items.length + ' 件');
for (const item of items) {
  const row = itemRows.get(String(item.id));
  if (row === undefined) {
    findings.push('合わない: 記載 ' + item.file + ' の ' + item.start + '〜' + item.end + ' 行目の行が HTML にない');
    continue;
  }
  const basic = item.state === '切り出せた' ? item.text : '';
  if (pre(row, 'basic-text') !== basic) findings.push('合わない: ' + item.file + ' の ' + item.start + '〜' + item.end + ' 行目の基本設計の原文が、切り出した原文と違う');
}
if (findings.length) {
  process.stdout.write(findings.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('合う: 観点 ' + viewpoints.length + ' 件、記載 ' + items.length + ' 件\n');
