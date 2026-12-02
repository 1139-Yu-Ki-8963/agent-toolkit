#!/usr/bin/env node
// 結果の HTML の章と列の順、記載の並び、件数が一時フォルダの JSON と合い、原文の欄が元のファイルの行と合うかを確かめる。
// 使い方: node check-html.js --dir <一時フォルダ> --repo <リポジトリのフォルダ> --html <結果の HTML>
// 終了コード: 0 正常、1 指摘あり、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const CHAPTERS = ['突き合わせの条件', 'まとめ', '記載ごとの判定', '基本設計に無い仕様', '網羅'];
const HEADERS = [
  ['項目', '中身'],
  ['区分', '件数'],
  ['観点', '基本設計の場所', '基本設計の原文', '判定', '重さ', '詳細設計の場所', '詳細設計の原文', '決定の記録', '判定の理由'],
  ['観点', '詳細設計の場所', '詳細設計の原文', '理由'],
  ['観点', '対象か', '基本設計の資料', '詳細設計の資料', '読めない資料', '記載の件数', '区分ごとの件数']
];
const RANK = ['引き継がれていない・違う', '先送りのまま', '判定できない', '人の決定で変えた', '引き継がれている'];
const SEVERITIES = ['重大', '中', '軽'];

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
  let value;
  try {
    value = JSON.parse(readText(path.join(dir, name)));
  } catch (error) {
    fail(name + ' を JSON として読めない');
  }
  if (!Array.isArray(value)) fail(name + ' が配列でない');
  return value;
}

function unescape(text) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function attr(attrs, name) {
  const found = attrs.match(new RegExp(name + '="([^"]*)"'));
  return found ? unescape(found[1]) : null;
}

function rows(html, name) {
  return [...html.matchAll(new RegExp('<tr class="' + name + '"([^>]*)>([\\s\\S]*?)</tr>', 'g'))].map((found) => ({ attrs: found[1], body: found[2] }));
}

function sourceLines(repo, file, start, end) {
  const full = path.resolve(repo, file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return fs.readFileSync(full, 'utf8').split(/\r?\n/).slice(Number(start) - 1, Number(end)).join('\n');
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.repo || !args.html) fail('使い方: node check-html.js --dir <一時フォルダ> --repo <リポジトリのフォルダ> --html <結果の HTML>');
const html = readText(args.html);
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const items = readJson(args.dir, '記載の一覧.json');
const extras = readJson(args.dir, '基本設計に無い仕様.json');
const findings = [];
const chapters = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((found) => unescape(found[1]));
if (chapters.join('|') !== CHAPTERS.join('|')) findings.push('合わない: 章の見出しが「' + chapters.join('、') + '」で、決めた順は「' + CHAPTERS.join('、') + '」');
const tables = [...html.matchAll(/<table>([\s\S]*?)<\/table>/g)].map((found) => [...found[1].matchAll(/<th>([^<]*)<\/th>/g)].map((th) => unescape(th[1])));
HEADERS.forEach((expected, index) => {
  const actual = tables[index] || [];
  if (actual.join('|') !== expected.join('|')) findings.push('合わない: 「' + CHAPTERS[index] + '」の章の列が「' + actual.join('、') + '」で、決めた列は「' + expected.join('、') + '」');
});
const itemRows = rows(html, 'item');
const ids = new Map(itemRows.map((found) => [attr(found.attrs, 'data-id'), found]));
if (itemRows.length !== items.length) findings.push('合わない: 記載の行が ' + itemRows.length + ' 件で、記載の一覧.json は ' + items.length + ' 件');
for (const item of items) {
  const found = ids.get(String(item.id));
  if (!found) {
    findings.push('合わない: 記載 ' + item.file + ' の ' + item.start + '〜' + item.end + ' 行目の行が HTML にない');
    continue;
  }
  const basic = found.body.match(/<pre class="source" data-kind="基本設計"([^>]*)>/);
  const placed = basic && attr(basic[1], 'data-file') === String(item.file) && attr(basic[1], 'data-start') === String(item.start) && attr(basic[1], 'data-end') === String(item.end);
  if (item.state === '切り出せた' && !placed) findings.push('合わない: ' + item.file + ' の ' + item.start + '〜' + item.end + ' 行目の基本設計の原文の欄が、記載の場所を持たない');
}
const verdicts = itemRows.map((found) => attr(found.attrs, 'data-verdict'));
verdicts.forEach((verdict, index) => {
  if (!RANK.includes(verdict)) findings.push('合わない: 記載の行の判定「' + verdict + '」が 5 つの区分にない');
  else if (index > 0 && RANK.indexOf(verdict) < RANK.indexOf(verdicts[index - 1])) findings.push('合わない: 記載の行が区分の重い順に並んでいない(「' + verdicts[index - 1] + '」のあとに「' + verdict + '」)');
});
const extraRows = rows(html, 'extra');
if (extraRows.length !== extras.length) findings.push('合わない: 基本設計に無い仕様の行が ' + extraRows.length + ' 件で、基本設計に無い仕様.json は ' + extras.length + ' 件');
const viewpointRows = rows(html, 'viewpoint');
if (viewpointRows.length !== viewpoints.length) findings.push('合わない: 網羅の観点の行が ' + viewpointRows.length + ' 件で、観点と資料の場所.json は ' + viewpoints.length + ' 件');
const targets = viewpoints.filter((viewpoint) => viewpoint.scope !== '対象外');
const count = (verdict) => verdicts.filter((value) => value === verdict).length;
const severities = itemRows.filter((found) => attr(found.attrs, 'data-verdict') === RANK[0]).map((found) => attr(found.attrs, 'data-severity'));
const expected = new Map([
  [RANK[0], count(RANK[0]) + ' 件(' + SEVERITIES.map((value) => value + ' ' + severities.filter((entry) => entry === value).length + ' 件').join('、') + ')'],
  [RANK[1], count(RANK[1]) + ' 件'],
  [RANK[3], count(RANK[3]) + ' 件'],
  [RANK[4], count(RANK[4]) + ' 件'],
  [RANK[2], count(RANK[2]) + ' 件'],
  ['基本設計に無い仕様', extras.length + ' 件'],
  ['資料が見つからない観点', targets.filter((viewpoint) => !(viewpoint.basic && viewpoint.basic.length)).length + ' 件'],
  ['資料はあるが読めない観点', targets.filter((viewpoint) => [].concat(viewpoint.basic || [], viewpoint.detailed || []).some((entry) => entry.readable === false)).length + ' 件']
]);
const summaryRows = rows(html, 'summary');
if (summaryRows.map((found) => attr(found.attrs, 'data-kind')).join('|') !== [...expected.keys()].join('|')) findings.push('合わない: まとめの行の区分の並びが、決めた 8 行と違う');
for (const found of summaryRows) {
  const kind = attr(found.attrs, 'data-kind');
  const cells = [...found.body.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) => unescape(cell[1]));
  if (expected.has(kind) && cells[1] !== expected.get(kind)) findings.push('合わない: まとめの「' + kind + '」が「' + cells[1] + '」で、行から数えた値は「' + expected.get(kind) + '」');
}
let sources = 0;
for (const found of html.matchAll(/<pre class="source"([^>]*)>([\s\S]*?)<\/pre>/g)) {
  const file = attr(found[1], 'data-file');
  const text = unescape(found[2]);
  if (file === null) {
    if (text !== '') findings.push('合わない: 場所を持たない原文の欄に文がある(' + text.split('\n')[0] + ')');
    continue;
  }
  sources += 1;
  const start = attr(found[1], 'data-start');
  const end = attr(found[1], 'data-end');
  if (sourceLines(args.repo, file, start, end) !== text) findings.push('合わない: ' + file + ' の ' + start + '〜' + end + ' 行目の原文の欄が、元のファイルの行と違う');
}
if (findings.length) {
  process.stdout.write(findings.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('合う: 章 ' + chapters.length + ' 個、観点 ' + viewpoints.length + ' 件、記載 ' + items.length + ' 件、基本設計に無い仕様 ' + extras.length + ' 件、元のファイルと比べた原文の欄 ' + sources + ' 個\n');
