#!/usr/bin/env node
// 一時フォルダの 5 つの JSON から、詳細設計と決定の記録の原文を切り出し、突き合わせの条件、まとめ、記載ごとの判定、基本設計に無い仕様、網羅の 5 つの章を持つ結果の HTML を書く。
// 使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --repo <リポジトリのフォルダ> --started <開始日時> --out <書く HTML>
// 終了コード: 0 正常、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const RANK = ['引き継がれていない・違う', '先送りのまま', '判定できない', '人の決定で変えた', '引き継がれている'];
const SEVERITIES = ['重大', '中', '軽'];
const NEEDS_DECISION = ['人の決定で変えた', '先送りのまま'];
const CUT = '切り出せた';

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
  let value;
  try {
    value = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  } catch (error) {
    fail(name + ' を読めない: ' + path.join(dir, name));
  }
  if (!Array.isArray(value)) fail(name + ' が配列でない');
  return value;
}

function squash(text) {
  return String(text).replace(/\s+/g, '');
}

function cut(base, entry) {
  const result = Object.assign({}, entry, { state: '判定できない', reason: '', text: '' });
  const full = path.resolve(base, String(entry.file || ''));
  if (!entry.file || !fs.existsSync(full) || !fs.statSync(full).isFile()) return Object.assign(result, { reason: 'ファイル ' + entry.file + ' がない' });
  const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
  const start = Number(entry.start);
  const end = Number(entry.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > lines.length) return Object.assign(result, { reason: '行の範囲 ' + entry.start + '〜' + entry.end + ' 行目がファイルの外にある' });
  const text = lines.slice(start - 1, end).join('\n');
  if (!entry.phrase || !squash(text).includes(squash(entry.phrase))) return Object.assign(result, { reason: '照合する語句「' + entry.phrase + '」が ' + start + '〜' + end + ' 行目にない' });
  return Object.assign(result, { state: CUT, text: text });
}

function esc(text) {
  return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function place(entry) {
  return entry && entry.file ? entry.file + ' の ' + entry.start + '〜' + entry.end + ' 行目' : 'なし';
}

function source(kind, entry) {
  if (!entry || entry.state !== CUT) return '<pre class="source" data-kind="' + esc(kind) + '"></pre>';
  return '<pre class="source" data-kind="' + esc(kind) + '" data-file="' + esc(entry.file) + '" data-start="' + esc(entry.start) + '" data-end="' + esc(entry.end) + '">' + esc(entry.text) + '</pre>';
}

function files(list) {
  return list && list.length ? list.map((entry) => entry.file + (entry.heading ? '(' + entry.heading + ')' : '')).join('、') : 'なし';
}

function row(cells, attrs) {
  return '<tr ' + attrs + '>' + cells.map((cell) => '<td>' + cell + '</td>').join('') + '</tr>';
}

function table(headers, rows) {
  return '<table><thead><tr>' + headers.map((name) => '<th>' + esc(name) + '</th>').join('') + '</tr></thead><tbody>\n' + rows.join('\n') + '\n</tbody></table>';
}

function decide(item, verdict, detailed, decision) {
  const unknown = (reason) => ({ verdict: '判定できない', severity: 'なし', reason: reason, decision: null });
  if (item.state !== CUT) return unknown(item.reason);
  if (!verdict) return unknown('判定の結果がない');
  if (!RANK.includes(verdict.verdict)) fail('判定の結果.json の判定の値が 5 つの区分にない: ' + verdict.verdict);
  const broken = verdict.verdict === RANK[0] && !SEVERITIES.includes(verdict.severity);
  if (broken) fail('判定の結果.json の重さの値が重大、中、軽にない: ' + verdict.severity);
  if (detailed && detailed.state !== CUT) return unknown('詳細設計の場所 ' + place(detailed) + ' を切り出せない(' + detailed.reason + ')');
  if (NEEDS_DECISION.includes(verdict.verdict) && !decision) return unknown('決定の記録の場所がない');
  if (NEEDS_DECISION.includes(verdict.verdict) && decision.state !== CUT) return unknown('決定の記録の場所 ' + place(decision) + ' を切り出せない(' + decision.reason + ')');
  const severity = verdict.verdict === RANK[0] ? verdict.severity : 'なし';
  return { verdict: verdict.verdict, severity: severity, reason: verdict.reason, decision: NEEDS_DECISION.includes(verdict.verdict) ? decision : null };
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.feature || !args.repo || !args.started || !args.out) fail('使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --repo <フォルダ> --started <開始日時> --out <HTML>');
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const items = readJson(args.dir, '記載の一覧.json');
const verdicts = new Map(readJson(args.dir, '判定の結果.json').map((entry) => [String(entry.id), entry]));
const extras = readJson(args.dir, '基本設計に無い仕様.json');
const quotes = new Map(readJson(args.dir, '引用の場所.json').map((entry) => [String(entry.owner) + '/' + entry.kind, cut(args.repo, entry)]));
const byId = new Map(viewpoints.map((viewpoint) => [String(viewpoint.id), viewpoint]));
const label = (id) => {
  const viewpoint = byId.get(String(id)) || { area: '', deliverable: '', element: String(id) };
  return viewpoint.area + ' / ' + viewpoint.deliverable + ' / ' + String(viewpoint.element).split(': ')[0];
};
const decided = items.map((item) => {
  const detailed = quotes.get(String(item.id) + '/詳細設計');
  const result = decide(item, verdicts.get(String(item.id)), detailed, quotes.get(String(item.id) + '/決定の記録'));
  return Object.assign({ item: item, detailed: item.state === CUT ? detailed : undefined }, result);
});
const sorted = decided.map((entry, index) => ({ entry: entry, index: index })).sort((a, b) => RANK.indexOf(a.entry.verdict) - RANK.indexOf(b.entry.verdict) || a.index - b.index).map((pair) => pair.entry);
const itemRows = sorted.map((entry) => row([
  esc(label(entry.item.viewpoint)), esc(place(entry.item)), source('基本設計', entry.item), esc(entry.verdict), esc(entry.severity),
  esc(place(entry.detailed)), source('詳細設計', entry.detailed), entry.decision ? esc(place(entry.decision)) + source('決定の記録', entry.decision) : 'なし', esc(entry.reason)
], 'class="item" data-id="' + esc(entry.item.id) + '" data-verdict="' + esc(entry.verdict) + '" data-severity="' + esc(entry.severity) + '"'));
const extraRows = extras.map((extra) => {
  const quote = quotes.get(String(extra.id) + '/基本設計に無い仕様');
  const note = !quote ? '(詳細設計の場所がない)' : quote.state !== CUT ? '(詳細設計の原文を切り出せない: ' + quote.reason + ')' : '';
  return row([esc(label(extra.viewpoint)), esc(place(quote)), source('詳細設計', quote), esc(extra.searched + note)], 'class="extra" data-id="' + esc(extra.id) + '"');
});
const counts = (list) => RANK.map((value) => value + ' ' + list.filter((entry) => entry.verdict === value).length + ' 件').join('、');
const notWritten = (viewpoint) => viewpoint.scope !== '対象外' && !(viewpoint.basic && viewpoint.basic.length);
const unreadable = (viewpoint) => [].concat(viewpoint.basic || [], viewpoint.detailed || []).filter((entry) => entry.readable === false);
const viewpointRows = viewpoints.map((viewpoint) => {
  const own = decided.filter((entry) => String(entry.item.viewpoint) === String(viewpoint.id));
  const excluded = viewpoint.scope === '対象外';
  const scope = excluded ? '対象外(' + viewpoint.scopeReason + ')' : '対象';
  const byVerdict = excluded ? 'なし' : notWritten(viewpoint) ? '基本設計に書かれていない観点' : own.length ? counts(own) : 'なし';
  const cells = [label(viewpoint.id), scope, files(viewpoint.basic), files(viewpoint.detailed), unreadable(viewpoint).map((entry) => entry.file).join('、') || 'なし', excluded ? 'なし' : own.length + ' 件', byVerdict];
  return row(cells.map(esc), 'class="viewpoint" data-id="' + esc(viewpoint.id) + '" data-scope="' + (excluded ? '対象外' : '対象') + '" data-result="' + (notWritten(viewpoint) ? '基本設計に書かれていない' : 'あり') + '"');
});
const targets = viewpoints.filter((viewpoint) => viewpoint.scope !== '対象外');
const breakdown = SEVERITIES.map((value) => value + ' ' + decided.filter((entry) => entry.verdict === RANK[0] && entry.severity === value).length + ' 件').join('、');
const summary = [
  [RANK[0], decided.filter((entry) => entry.verdict === RANK[0]).length + ' 件(' + breakdown + ')'],
  [RANK[1], decided.filter((entry) => entry.verdict === RANK[1]).length + ' 件'],
  [RANK[3], decided.filter((entry) => entry.verdict === RANK[3]).length + ' 件'],
  [RANK[4], decided.filter((entry) => entry.verdict === RANK[4]).length + ' 件'],
  [RANK[2], decided.filter((entry) => entry.verdict === RANK[2]).length + ' 件'],
  ['基本設計に無い仕様', extras.length + ' 件'],
  ['資料が見つからない観点', targets.filter(notWritten).length + ' 件'],
  ['資料はあるが読めない観点', targets.filter((viewpoint) => unreadable(viewpoint).length).length + ' 件']
].map((pair) => row([esc(pair[0]), esc(pair[1])], 'class="summary" data-kind="' + esc(pair[0]) + '"'));
const started = String(args.started).replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})$/, '$1 $2:$3');
const conditions = [['機能の名前', args.feature], ['リポジトリのフォルダ', args.repo], ['突き合わせた日時', started], ['観点の出どころ', 'IPA「機能要件の合意形成ガイド」(2010 年)の構成要素']].map((pair) => row([esc(pair[0]), esc(pair[1])], 'class="condition"'));
const html = [
  '<!doctype html>',
  '<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせの結果</title>',
  '<style>body{font-family:sans-serif;margin:16px;line-height:1.6}table{border-collapse:collapse;width:100%;margin:8px 0 24px}th,td{border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left}th{background:#eee}pre{white-space:pre-wrap;margin:0;font-family:inherit}</style>',
  '</head><body>',
  '<h1>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせの結果</h1>',
  '<h2>突き合わせの条件</h2>',
  table(['項目', '中身'], conditions),
  '<h2>まとめ</h2>',
  table(['区分', '件数'], summary),
  '<h2>記載ごとの判定</h2>',
  table(['観点', '基本設計の場所', '基本設計の原文', '判定', '重さ', '詳細設計の場所', '詳細設計の原文', '決定の記録', '判定の理由'], itemRows),
  '<h2>基本設計に無い仕様</h2>',
  table(['観点', '詳細設計の場所', '詳細設計の原文', '理由'], extraRows),
  '<h2>網羅</h2>',
  table(['観点', '対象か', '基本設計の資料', '詳細設計の資料', '読めない資料', '記載の件数', '区分ごとの件数'], viewpointRows),
  '</body></html>',
  ''
].join('\n');
try {
  fs.writeFileSync(args.out, html);
} catch (error) {
  fail('結果の HTML を書けない: ' + args.out);
}
