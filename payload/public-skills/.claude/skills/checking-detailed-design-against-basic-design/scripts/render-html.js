#!/usr/bin/env node
// 一時フォルダの 3 つの JSON から、網羅と記載ごとの判定を持つ結果の HTML を書く。
// 使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --repo <リポジトリのフォルダ> --started <開始日時> --out <書く HTML>
// 終了コード: 0 正常、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const VALUES = ['引き継がれている', '引き継がれていない', '判定できない'];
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

function readJson(dir, name) {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    if (!Array.isArray(value)) fail(name + ' が配列でない');
    return value;
  } catch (error) {
    return fail(name + ' を読めない: ' + path.join(dir, name));
  }
}

function esc(text) {
  return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function place(entry) {
  return entry && entry.file ? entry.file + ' の ' + entry.start + '〜' + entry.end + ' 行目' : 'なし';
}

function files(list) {
  return list && list.length ? list.map((entry) => entry.file + (entry.heading ? '(' + entry.heading + ')' : '')).join('、') : 'なし';
}

function decide(item, verdict) {
  if (item.state !== '切り出せた') return { verdict: '判定できない', reason: item.reason, votes: 'なし', detailed: null };
  if (!verdict) return { verdict: '判定できない', reason: '判定の結果がない', votes: 'なし', detailed: null };
  return { verdict: verdict.verdict, reason: verdict.reason, votes: verdict.votes, detailed: verdict.detailed };
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.feature || !args.repo || !args.started || !args.out) fail('使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --repo <フォルダ> --started <開始日時> --out <HTML>');
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const items = readJson(args.dir, '記載の一覧.json');
const verdicts = new Map(readJson(args.dir, '判定の結果.json').map((entry) => [String(entry.id), entry]));
const label = (viewpoint) => viewpoint.area + ' / ' + viewpoint.deliverable + ' / ' + viewpoint.element;
const byViewpoint = new Map(viewpoints.map((viewpoint) => [String(viewpoint.id), []]));
const itemRows = [];
for (const item of items) {
  const decided = decide(item, verdicts.get(String(item.id)));
  if (byViewpoint.has(String(item.viewpoint))) byViewpoint.get(String(item.viewpoint)).push(decided.verdict);
  const viewpoint = viewpoints.find((entry) => String(entry.id) === String(item.viewpoint)) || { area: '', deliverable: '', element: item.viewpoint };
  itemRows.push('<tr class="item" data-id="' + esc(item.id) + '"><td>' + esc(label(viewpoint)) + '</td><td>' + esc(place(item)) + '</td><td><pre class="basic-text">' + esc(item.state === '切り出せた' ? item.text : '') + '</pre></td><td>' + esc(decided.verdict) + '</td><td>' + esc(place(decided.detailed)) + '</td><td>' + esc(decided.reason) + '</td><td>' + esc(decided.votes) + '</td></tr>');
}
const viewpointRows = [];
const missing = [];
for (const viewpoint of viewpoints) {
  const list = byViewpoint.get(String(viewpoint.id));
  const counts = VALUES.map((value) => value + ' ' + list.filter((entry) => entry === value).length + ' 件').join('、');
  const result = list.length === 0 ? NOT_WRITTEN : '記載 ' + list.length + ' 件';
  if (!viewpoint.basic || !viewpoint.basic.length || !viewpoint.detailed || !viewpoint.detailed.length) missing.push('<li class="no-source">' + esc(label(viewpoint)) + '(基本設計の資料: ' + esc(files(viewpoint.basic)) + '。詳細設計の資料: ' + esc(files(viewpoint.detailed)) + ')</li>');
  viewpointRows.push('<tr class="viewpoint" data-id="' + esc(viewpoint.id) + '" data-result="' + esc(list.length === 0 ? NOT_WRITTEN : 'あり') + '"><td>' + esc(viewpoint.area) + '</td><td>' + esc(viewpoint.deliverable) + '</td><td>' + esc(viewpoint.element) + '</td><td>' + esc(files(viewpoint.basic)) + '</td><td>' + esc(files(viewpoint.detailed)) + '</td><td>' + esc(result) + '</td><td>' + esc(list.length ? counts : 'なし') + '</td></tr>');
}
const started = String(args.started).replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})$/, '$1 $2:$3');
const html = [
  '<!doctype html>',
  '<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせの結果</title>',
  '<style>body{font-family:sans-serif;margin:16px;line-height:1.6}table{border-collapse:collapse;width:100%;margin:8px 0 24px}th,td{border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left}th{background:#eee}pre{white-space:pre-wrap;margin:0;font-family:inherit}</style>',
  '</head><body>',
  '<h1>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせの結果</h1>',
  '<h2>突き合わせの条件</h2>',
  '<ul><li>機能の名前: ' + esc(args.feature) + '</li><li>リポジトリのフォルダ: ' + esc(args.repo) + '</li><li>突き合わせた日時: ' + esc(started) + '</li><li>観点の出どころ: IPA「機能要件の合意形成ガイド」(2010 年)の 6 つの技術領域の構成要素</li></ul>',
  '<h2>網羅</h2>',
  '<p>観点の数: ' + viewpoints.length + ' 件。基本設計の記載の数: ' + items.length + ' 件。基本設計に書かれていない観点の数: ' + viewpointRows.filter((row) => row.includes('data-result="' + NOT_WRITTEN + '"')).length + ' 件。</p>',
  '<table><thead><tr><th>領域</th><th>工程成果物</th><th>基本設計で決めること</th><th>基本設計の資料</th><th>詳細設計の資料</th><th>観点の結果</th><th>判定ごとの件数</th></tr></thead><tbody>',
  ...viewpointRows,
  '</tbody></table>',
  '<h2>資料が見つからなかった観点</h2>',
  missing.length ? '<ul>' + missing.join('') + '</ul>' : '<p>なし</p>',
  '<h2>記載ごとの判定</h2>',
  '<table><thead><tr><th>観点</th><th>基本設計の場所</th><th>基本設計の原文</th><th>判定</th><th>詳細設計の場所</th><th>判定の理由</th><th>判定者の票</th></tr></thead><tbody>',
  ...itemRows,
  '</tbody></table>',
  '</body></html>',
  ''
].join('\n');
try {
  fs.writeFileSync(args.out, html);
} catch (error) {
  fail('結果の HTML を書けない: ' + args.out);
}
