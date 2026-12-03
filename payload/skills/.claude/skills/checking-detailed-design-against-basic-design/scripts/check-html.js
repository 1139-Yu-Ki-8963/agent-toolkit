#!/usr/bin/env node
// 突き合わせのレポートの HTML の章の順、件数の食い違い、差分の並び、原文の欄が元のファイルの行と合うかを確かめる。
// 使い方: node check-html.js --dir <一時フォルダ> --repo <リポジトリのフォルダ> --html <結果の HTML>
// 終了コード: 0 正常、1 指摘あり、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const CHAPTERS = ['突き合わせの条件とインプット', 'ひと目で分かる結果', '仕様の件数と差分の件数', '差分の一覧', '人の決定で違っている仕様', '確かめられなかった仕様', 'AI に渡す材料'];
const COLUMNS = ['工程成果物', '基本設計の仕様', '詳細設計の仕様', '一致', '不一致', '人の決定', '確かめられない'];
const GROUPS = ['重大', '中', '軽', '基本設計に無い'];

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

function tags(html, tag, name) {
  return [...html.matchAll(new RegExp('<' + tag + ' class="' + name + '"([^>]*)>', 'g'))].map((found) => found[1]);
}

function sourceLines(repo, file, start, end) {
  const full = path.resolve(repo, file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return fs.readFileSync(full, 'utf8').split(/\r?\n/).slice(Number(start) - 1, Number(end)).join('\n');
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.repo || !args.html) fail('使い方: node check-html.js --dir <一時フォルダ> --repo <リポジトリのフォルダ> --html <結果の HTML>');
const html = readText(args.html);
const items = readJson(args.dir, '記載の一覧.json');
const extras = readJson(args.dir, '基本設計に無い仕様.json');
const findings = [];
const chapters = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((found) => unescape(found[1]));
if (chapters.join('|') !== CHAPTERS.join('|')) findings.push('合わない: 章の見出しが「' + chapters.join('、') + '」で、決めた順は「' + CHAPTERS.join('、') + '」');
const head = html.match(/<thead>([\s\S]*?)<\/thead>/);
const columns = head ? [...head[1].matchAll(/<th>([^<]*)<\/th>/g)].map((found) => unescape(found[1])) : [];
if (columns.join('|') !== COLUMNS.join('|')) findings.push('合わない: 仕様の件数と差分の件数の表の列が「' + columns.join('、') + '」で、決めた列は「' + COLUMNS.join('、') + '」');
const countRows = tags(html, 'tr', 'count').map((attrs) => String(attr(attrs, 'data-values')).split(',').map(Number));
const totalFound = html.match(/<tr class="total" data-values="([^"]*)"/);
const total = totalFound ? totalFound[1].split(',').map(Number) : [];
const sums = [0, 1, 2, 3, 4, 5].map((index) => countRows.reduce((sum, values) => sum + values[index], 0));
if (total.join(',') !== sums.join(',')) findings.push('合わない: 合計の行が「' + total.join('、') + '」で、工程成果物の行を足した値は「' + sums.join('、') + '」');
const diffs = tags(html, 'article', 'diff');
const extraDiffs = diffs.filter((attrs) => attr(attrs, 'data-kind') === '基本設計に無い');
const humans = tags(html, 'article', 'human');
const unknowns = tags(html, 'article', 'unknown');
if (total[0] !== items.length) findings.push('合わない: 基本設計の仕様の合計が ' + total[0] + ' 件で、記載の一覧.json は ' + items.length + ' 件');
if (extraDiffs.length !== extras.length) findings.push('合わない: 基本設計に無い差分が ' + extraDiffs.length + ' 件で、基本設計に無い仕様.json は ' + extras.length + ' 件');
if (total[3] !== diffs.length) findings.push('合わない: 不一致の合計が ' + total[3] + ' 件で、差分の一覧は ' + diffs.length + ' 件');
if (total[4] !== humans.length) findings.push('合わない: 人の決定の合計が ' + total[4] + ' 件で、人の決定で違っている仕様は ' + humans.length + ' 件');
if (total[5] !== unknowns.length) findings.push('合わない: 確かめられないの合計が ' + total[5] + ' 件で、確かめられなかった仕様は ' + unknowns.length + ' 件');
if (total[0] !== total[2] + (total[3] - extras.length) + total[4] + total[5]) findings.push('合わない: 基本設計の仕様 ' + total[0] + ' 件が、一致、基本設計の側の不一致、人の決定、確かめられないの和と違う');
const cardValue = (kind) => {
  const found = html.match(new RegExp('class="value" data-kind="' + kind + '" data-value="([^"]*)">([^<]*)<'));
  return found ? { value: Number(found[1]), text: unescape(found[2]) } : null;
};
const matchedCard = cardValue('一致');
const diffCard = cardValue('不一致');
const resultCard = cardValue('結果');
if (!matchedCard || matchedCard.value !== total[2]) findings.push('合わない: 一致の枠の件数が、合計の行の一致 ' + total[2] + ' 件と違う');
if (!diffCard || diffCard.value !== diffs.length) findings.push('合わない: 不一致の枠の件数が、差分の一覧の ' + diffs.length + ' 件と違う');
const expectedResult = diffs.length === 0 && unknowns.length === 0 ? '完全一致' : '不一致 ' + diffs.length + ' 件' + (diffs.length === 0 ? '(確かめられない ' + unknowns.length + ' 件)' : '');
if (!resultCard || resultCard.text !== expectedResult) findings.push('合わない: 結果の枠が「' + (resultCard ? resultCard.text : 'なし') + '」で、差分から決まる値は「' + expectedResult + '」');
const groups = [...html.matchAll(/<details class="group" data-group="([^"]*)"/g)].map((found) => unescape(found[1])).filter((name) => GROUPS.includes(name));
const order = groups.map((name) => GROUPS.indexOf(name));
if (order.some((value, index) => index > 0 && value <= order[index - 1])) findings.push('合わない: 差分の一覧のまとまりが「' + groups.join('、') + '」で、重大、中、軽、基本設計に無いの順でない');
for (const found of html.matchAll(/<ul class="files"([^>]*)>([\s\S]*?)<\/ul>/g)) {
  const kind = attr(found[1], 'data-kind');
  const expected = Number(attr(found[1], 'data-count'));
  const count = (found[2].match(/<li>/g) || []).length;
  const empty = expected === 0 && found[2] === '<li>なし</li>';
  if (!empty && count !== expected) findings.push('合わない: インプットの資料の一覧「' + kind + '」の行の数 ' + count + ' が、見出しの件数 ' + expected + ' と違う');
}
const material = html.match(/<pre id="material">([\s\S]*?)<\/pre>/);
const materialCount = material ? (unescape(material[1]).match(/^- 番号: /gm) || []).length : -1;
if (materialCount !== diffs.length) findings.push('合わない: AI に渡す材料の差分が ' + materialCount + ' 件で、差分の一覧は ' + diffs.length + ' 件');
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
process.stdout.write('合う: 章 ' + chapters.length + ' 個、記載 ' + items.length + ' 件、差分 ' + diffs.length + ' 件、元のファイルと比べた原文の欄 ' + sources + ' 個\n');
