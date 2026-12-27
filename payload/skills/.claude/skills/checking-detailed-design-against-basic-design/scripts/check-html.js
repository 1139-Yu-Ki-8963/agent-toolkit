#!/usr/bin/env node
// 目的: 突き合わせのレポートの HTML の章の順、件数、差分の並び、読めなかった資料の一覧、詳細設計にだけある仕様の振り分け、原文の欄が、一時フォルダの JSON と元のファイルに合うかを確かめる。
// 引数: --dir "<一時フォルダ>" --repo "<リポジトリのフォルダ>" --html "<結果の HTML>" --feature "<機能の名前>"
// 読むもの: <結果の HTML>、<一時フォルダ> の JSON、<リポジトリのフォルダ> の下の資料
// 書くもの: なし
// 終了コード: 0 は正常。1 は指摘あり。2 は呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const CHAPTERS = ['突き合わせの条件とインプット', 'ひと目で分かる結果', '仕様の件数と差分の件数', '差分の一覧', '確かめられなかった仕様', 'AI に渡す材料'];
const COLUMNS = ['工程成果物', '基本設計の仕様', '一致', '不一致', '確かめられない'];
const GROUPS = ['重大', '中', '軽', '基本設計に無い'];
const SIDES = ['基本設計', '詳細設計', '共通'];
const EXTRA_UNKNOWN = '詳細設計にだけある仕様';
const NOT_READ = '依頼で指定していないので、読んでいない';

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

function nfc(text) {
  return String(text == null ? '' : text).normalize('NFC');
}

function named(file, feature) {
  return path.parse(nfc(file)).name.includes(nfc(feature));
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
if (!args.dir || !args.repo || !args.html || !args.feature) fail('使い方: node check-html.js --dir <一時フォルダ> --repo <リポジトリのフォルダ> --html <結果の HTML> --feature <機能の名前>');
const html = readText(args.html);
const items = readJson(args.dir, '記載の一覧.json');
const extras = readJson(args.dir, '基本設計に無い仕様.json');
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const quotes = readJson(args.dir, '引用の場所.json');
const unreadables = quotes.filter((entry) => entry.kind === '読めない資料');
const byId = new Map(viewpoints.map((viewpoint) => [String(viewpoint.id), viewpoint]));
const assigned = new Set(viewpoints.flatMap((viewpoint) => [].concat(viewpoint.basic || [], viewpoint.detailed || [])).filter((entry) => entry.readable === false).map((entry) => nfc(entry.file)));
const specified = new Set(unreadables.filter((entry) => entry.specified === true).map((entry) => nfc(entry.file)));
const sharedBlockers = unreadables.filter((entry) => !assigned.has(nfc(entry.file)) && ((entry.side !== SIDES[1] && named(entry.file, args.feature)) || (entry.specified === true && entry.side === SIDES[0]))).map((entry) => entry.file);
const blockersOf = (id) => [...new Set(((byId.get(String(id)) || {}).basic || []).filter((entry) => entry.readable === false).map((entry) => entry.file).concat(sharedBlockers))];
const label = (id) => { const viewpoint = byId.get(String(id)) || { area: '', deliverable: '', element: String(id) }; return viewpoint.area + ' / ' + viewpoint.deliverable + ' / ' + String(viewpoint.element).split(': ')[0]; };
const extraViewpoints = (extra) => Array.isArray(extra.viewpoints) && extra.viewpoints.length ? extra.viewpoints.map(String) : [String(extra.viewpoint)];
const findings = [];
const quoteIds = quotes.map((entry) => String(entry.id));
const repeated = [...new Set(quoteIds.filter((id, index) => quoteIds.indexOf(id) !== index))];
if (repeated.length) findings.push('合わない: 引用の場所.json の id ' + repeated.join('、') + ' が 2 つ以上の行で重なる');
for (const entry of unreadables) if (entry.owner !== entry.file || entry.id !== entry.file + '/読めない資料') findings.push('合わない: 引用の場所.json の読めない資料 ' + entry.file + ' の owner か id が、ファイルの相対パスと「<ファイルの相対パス>/読めない資料」でない');
for (const entry of unreadables) if (!SIDES.includes(entry.side)) findings.push('合わない: 引用の場所.json の読めない資料 ' + entry.file + ' の side が「' + entry.side + '」で、基本設計、詳細設計、共通のどれでもない');
const chapters = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((found) => unescape(found[1]));
if (chapters.join('|') !== CHAPTERS.join('|')) findings.push('合わない: 章の見出しが「' + chapters.join('、') + '」で、決めた順は「' + CHAPTERS.join('、') + '」');
const head = html.match(/<thead>([\s\S]*?)<\/thead>/);
const columns = head ? [...head[1].matchAll(/<th>([^<]*)<\/th>/g)].map((found) => unescape(found[1])) : [];
if (columns.join('|') !== COLUMNS.join('|')) findings.push('合わない: 仕様の件数と差分の件数の表の列が「' + columns.join('、') + '」で、決めた列は「' + COLUMNS.join('、') + '」');
const countRows = tags(html, 'tr', 'count').map((attrs) => String(attr(attrs, 'data-values')).split(',').map(Number));
const totalFound = html.match(/<tr class="total" data-values="([^"]*)"/);
const total = totalFound ? totalFound[1].split(',').map(Number) : [];
const sums = [0, 1, 2, 3].map((index) => countRows.reduce((sum, values) => sum + values[index], 0));
if (total.join(',') !== sums.join(',')) findings.push('合わない: 合計の行が「' + total.join('、') + '」で、工程成果物の行を加えた値は「' + sums.join('、') + '」');
const diffs = tags(html, 'article', 'diff');
const extraDiffs = diffs.filter((attrs) => attr(attrs, 'data-kind') === '基本設計に無い');
const unknowns = tags(html, 'article', 'unknown');
const unknownBlocks = [...html.matchAll(/<article class="unknown"([^>]*)>([\s\S]*?)<\/article>/g)].map((found) => ({ attrs: found[1], reason: unescape((found[2].match(/<p class="reason">理由: ([\s\S]*?)<\/p>/) || ['', ''])[1]) }));
const extraUnknowns = unknownBlocks.filter((block) => attr(block.attrs, 'data-kind') === EXTRA_UNKNOWN);
const diffIds = new Set(extraDiffs.map((attrs) => attr(attrs, 'data-id')));
const unknownById = new Map(extraUnknowns.map((block) => [attr(block.attrs, 'data-id'), block]));
const diffBlocks = [...html.matchAll(/<article class="diff"([^>]*)>([\s\S]*?)<\/article>/g)].map((found) => ({ attrs: found[1], body: found[2], reason: unescape((found[2].match(/<p class="reason">理由: ([\s\S]*?)<\/p>/) || ['', ''])[1]) }));
const extraById = new Map(diffBlocks.filter((block) => attr(block.attrs, 'data-kind') === '基本設計に無い').map((block) => [attr(block.attrs, 'data-id'), block]));
let blocked = 0;
for (const extra of extras) {
  const id = String(extra.id);
  const perViewpoint = extraViewpoints(extra).map((viewpoint) => ({ viewpoint: viewpoint, files: blockersOf(viewpoint) }));
  const whole = perViewpoint.every((entry) => entry.files.length > 0);
  const blockers = whole ? [...new Set(perViewpoint.flatMap((entry) => entry.files))] : [];
  if (whole) blocked += 1;
  if (whole && (!unknownById.has(id) || diffIds.has(id))) findings.push('合わない: 詳細設計にだけある仕様 ' + id + ' は、すべての観点に読めない基本設計の資料 ' + blockers.join('、') + ' が当たるので確かめられなかった仕様に入るはずが、入っていない');
  const missing = whole && unknownById.has(id) ? blockers.filter((file) => !unknownById.get(id).reason.includes(file)) : [];
  if (missing.length) findings.push('合わない: 確かめられなかった仕様 ' + id + ' の理由に、読めなかった資料 ' + missing.join('、') + ' の名前がない');
  if (!whole && (!diffIds.has(id) || unknownById.has(id))) findings.push('合わない: 詳細設計にだけある仕様 ' + id + ' は、すべての観点には読めない基本設計の資料が当たらないので基本設計に無い差分に入るはずが、入っていない');
  const notes = !whole && extraById.has(id) ? perViewpoint.filter((entry) => entry.files.length > 0 && !extraById.get(id).reason.includes('(観点 ' + label(entry.viewpoint) + ' の基本設計の資料 ' + entry.files.join('、') + ' を読めないので、その観点では基本設計に元の記載があるかを確かめられない)')) : [];
  if (notes.length) findings.push('合わない: 基本設計に無い差分 ' + id + ' の理由に、観点 ' + notes.map((entry) => label(entry.viewpoint)).join('、') + ' の読めなかった資料の添え書きがない');
}
for (const block of diffBlocks.filter((entry) => attr(entry.attrs, 'data-kind') !== '基本設計に無い')) {
  const sources = [...block.body.matchAll(/<pre class="source"([^>]*)>/g)].map((found) => [attr(found[1], 'data-kind'), attr(found[1], 'data-file'), attr(found[1], 'data-start'), attr(found[1], 'data-end')].join('|'));
  const shown = new Set(sources);
  const twice = [...new Set(sources.filter((key, index) => sources.indexOf(key) !== index))];
  if (twice.length) findings.push('合わない: 差分 ' + attr(block.attrs, 'data-id') + ' が、同じ場所の原文の枠を 2 つ以上持つ(' + twice.map((key) => key.split('|').join(' ')).join('、') + ')');
  for (const item of String(attr(block.attrs, 'data-items')).split(',')) {
    for (const quote of quotes.filter((entry) => String(entry.owner) === item && (entry.kind === '詳細設計' || entry.kind === '決定の記録'))) {
      const where = quote.file + ' の ' + quote.start + '〜' + quote.end + ' 行目';
      if (!shown.has([quote.kind, quote.file, quote.start, quote.end].join('|')) && !block.reason.includes(where)) findings.push('合わない: 差分 ' + attr(block.attrs, 'data-id') + ' が、記載 ' + item + ' の' + quote.kind + 'の場所 ' + where + ' を持たない');
    }
  }
}
if (total[0] !== items.length) findings.push('合わない: 基本設計の仕様の合計が ' + total[0] + ' 件で、記載の一覧.json の記載の数 ' + items.length + ' と違う');
if (extraDiffs.length !== extras.length - blocked) findings.push('合わない: 基本設計に無い差分が ' + extraDiffs.length + ' 件で、読めない基本設計の資料を持たない詳細設計にだけある仕様は ' + (extras.length - blocked) + ' 件');
if (extraUnknowns.length !== blocked) findings.push('合わない: 確かめられなかった仕様のうち詳細設計にだけある仕様が ' + extraUnknowns.length + ' 件で、読めない基本設計の資料を持つ詳細設計にだけある仕様は ' + blocked + ' 件');
if (total[2] !== diffs.length) findings.push('合わない: 不一致の合計が ' + total[2] + ' 件で、差分の一覧は ' + diffs.length + ' 件');
if (total[3] !== unknowns.length) findings.push('合わない: 確かめられないの合計が ' + total[3] + ' 件で、確かめられなかった仕様は ' + unknowns.length + ' 件');
if (total[0] !== total[1] + (total[2] - (extras.length - blocked)) + (total[3] - blocked)) findings.push('合わない: 基本設計の仕様 ' + total[0] + ' 件が、一致、基本設計の側の不一致、基本設計の側の確かめられないの和と違う');
const cardValue = (kind) => {
  const found = html.match(new RegExp('class="value" data-kind="' + kind + '" data-value="([^"]*)">([^<]*)<'));
  return found ? { value: Number(found[1]), text: unescape(found[2]) } : null;
};
const matchedCard = cardValue('一致');
const diffCard = cardValue('不一致');
const resultCard = cardValue('結果');
if (!matchedCard || matchedCard.value !== total[1]) findings.push('合わない: 一致の枠の件数が、合計の行の一致 ' + total[1] + ' 件と違う');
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
  const empty = expected === 0 && (found[2] === '<li>なし</li>' || found[2] === '<li>' + NOT_READ + '</li>');
  if (!empty && count !== expected) findings.push('合わない: インプットの資料の一覧「' + kind + '」の行の数 ' + count + ' が、見出しの件数 ' + expected + ' と違う');
}
const unreadableList = html.match(/<ul class="files" data-kind="読めない" data-count="(\d+)">([\s\S]*?)<\/ul>/);
const listed = unreadableList && unreadableList[1] !== '0' ? [...unreadableList[2].matchAll(/<li>([^<]*)<\/li>/g)].map((found) => unescape(found[1])) : [];
const strays = listed.filter((file) => !assigned.has(nfc(file)) && !named(file, args.feature) && !specified.has(nfc(file)));
if (strays.length) findings.push('合わない: 読めなかった資料 ' + strays.join('、') + ' が、観点に振り分けた資料でも、ファイルの名前に機能の名前を持つ資料でも、依頼で指定した資料でもない');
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
process.stdout.write('合う: 章 ' + chapters.length + ' 個、記載 ' + items.length + ' 件、差分 ' + diffs.length + ' 件、確かめられなかった仕様 ' + unknowns.length + ' 件、読めなかった資料 ' + listed.length + ' 件、元のファイルと比べた原文の欄 ' + sources + ' 個\n');
