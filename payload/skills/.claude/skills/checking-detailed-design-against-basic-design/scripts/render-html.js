#!/usr/bin/env node
// 一時フォルダの 5 つの JSON から、詳細設計と決定の記録の原文を切り出し、突き合わせのレポートの HTML を書く。
// 章は、突き合わせの条件とインプット、ひと目で分かる結果、仕様の件数と差分の件数、差分の一覧、人の決定で違っている仕様、確かめられなかった仕様、AI に渡す材料の 7 つ。
// 使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --request <依頼の文> --repo <リポジトリのフォルダ> --started <開始日時> --out <書く HTML>
// 終了コード: 0 正常、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const RANK = ['引き継がれていない・違う', '先送りのまま', '判定できない', '人の決定で変えた', '引き継がれている'];
const SEVERITIES = ['重大', '中', '軽'];
const NEEDS_DECISION = ['人の決定で変えた', '先送りのまま'];
const CUT = '切り出せた';
const KINDS = ['詳細設計に無い', '内容が違う', '基本設計に無い'];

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

function list(title, kind, files) {
  const items = files.length ? files.map((file) => '<li>' + esc(file) + '</li>').join('') : '<li>なし</li>';
  return '<div class="box"><h3>' + esc(title) + '(' + files.length + ')</h3><ul class="files" data-kind="' + esc(kind) + '" data-count="' + files.length + '">' + items + '</ul></div>';
}

function card(kind, value, text, note, tone) {
  return '<div class="card ' + tone + '"><span class="label">' + esc(kind) + '</span><span class="value" data-kind="' + esc(kind) + '" data-value="' + value + '">' + esc(text) + '</span><span class="note">' + esc(note) + '</span></div>';
}

function cell(text) {
  return '<td>' + esc(text) + '</td>';
}

function diffBlock(diff) {
  const tag = diff.severity === 'なし' ? '' : '<span class="tag sev">' + esc(diff.severity) + '</span>';
  return '<article class="diff" data-id="' + esc(diff.id) + '" data-kind="' + esc(diff.kind) + '" data-severity="' + esc(diff.severity) + '">'
    + '<div class="tags">' + tag + '<span class="tag kind">' + esc(diff.kind) + '</span><span class="viewpoint">' + esc(diff.label) + '</span></div>'
    + '<div class="pair"><div class="side"><span class="where">基本設計 ' + esc(place(diff.basic)) + '</span>' + source('基本設計', diff.basic) + '</div>'
    + '<div class="side"><span class="where">詳細設計 ' + esc(place(diff.detailed)) + '</span>' + source('詳細設計', diff.detailed) + '</div></div>'
    + '<p class="reason">理由: ' + esc(diff.reason) + '</p></article>';
}

function group(title, kind, diffs, open) {
  if (!diffs.length) return '';
  return '<details class="group" data-group="' + esc(kind) + '"' + (open ? ' open' : '') + '><summary>' + esc(title) + '(' + diffs.length + ' 件)</summary>' + diffs.map(diffBlock).join('') + '</details>';
}

function material(diff, index) {
  const lines = ['- 番号: ' + (index + 1), '  種類: ' + diff.kind, '  重さ: ' + diff.severity, '  観点: ' + diff.label];
  lines.push('  基本設計: ' + (diff.basic && diff.basic.state === CUT ? place(diff.basic) + '「' + diff.basic.text.replace(/\n/g, ' / ') + '」' : 'なし'));
  lines.push('  詳細設計: ' + (diff.detailed && diff.detailed.state === CUT ? place(diff.detailed) + '「' + diff.detailed.text.replace(/\n/g, ' / ') + '」' : 'なし'));
  lines.push('  理由: ' + diff.reason);
  return lines.join('\n');
}

const CSS = [
  '*{box-sizing:border-box}',
  'body{margin:0;background:#F4F5F7;color:#1B1D21;font-family:"Noto Sans JP","Hiragino Sans",system-ui,sans-serif;line-height:1.6;overflow-wrap:anywhere}',
  'main{max-width:1180px;margin:0 auto;padding:32px 16px 64px;display:flex;flex-direction:column;gap:20px}',
  'h1{margin:0;font-size:26px;line-height:1.35}h2{margin:0 0 12px;font-size:18px}h3{margin:0 0 6px;font-size:14px}',
  'section{background:#FFF;border:1px solid #DDE0E6;border-radius:12px;padding:20px;min-width:0}',
  '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}',
  '.meta{display:flex;flex-direction:column;gap:2px;min-width:0}.meta span:first-child{font-size:12px;color:#4A5060}',
  '.request{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;margin:0}',
  'details.full summary{cursor:pointer;font-size:12px;color:#1F4FB8}details.full pre{max-height:240px;overflow:auto;white-space:pre-wrap;margin:6px 0 0;font-family:inherit}',
  '.box{border:1px solid #DDE0E6;border-radius:8px;padding:12px;min-width:0}',
  '.files{margin:0;padding-left:18px;max-height:200px;overflow:auto;font-family:ui-monospace,Menlo,monospace;font-size:12.5px}',
  '.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}',
  '.card{background:#FFF;border:1px solid #DDE0E6;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:6px;min-width:0}',
  '.card .label{font-size:13px;color:#4A5060}.card .value{font-size:30px;font-weight:700;line-height:1.2}.card .note{font-size:13px;color:#4A5060}',
  '.card.ok .value{color:#1F4FB8}.card.ng{background:#FFF6F1;border-color:#F1C7B0}.card.ng .value{color:#B4410C}',
  '.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:640px;font-size:14px}',
  'th,td{padding:8px 10px;border-top:1px solid #E6E8EC;text-align:right;vertical-align:top}th{background:#F4F5F7;white-space:nowrap}th:first-child,td:first-child{text-align:left}',
  'tr.total td{border-top:2px solid #1B1D21;font-weight:700}',
  'details.group{border:1px solid #DDE0E6;border-radius:10px;padding:10px 14px;margin-top:10px}details.group summary{cursor:pointer;font-weight:700}',
  '.diff{border-top:1px solid #E6E8EC;padding:12px 0;display:flex;flex-direction:column;gap:8px;min-width:0}',
  '.tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.tag{font-size:12px;font-weight:700;border-radius:999px;padding:2px 10px}',
  '.tag.sev{background:#B4410C;color:#FFF}.tag.kind{background:#FDE7DB;color:#8A3409}.viewpoint{font-weight:700;font-size:14px}',
  '.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}',
  '.side{background:#F4F5F7;border-radius:8px;padding:10px;min-width:0}.where{display:block;font-size:12px;color:#4A5060}',
  'pre.source{margin:4px 0 0;white-space:pre-wrap;max-height:180px;overflow:auto;font-family:ui-monospace,Menlo,monospace;font-size:12.5px}',
  'pre.source:empty::after{content:"該当する記載なし";color:#8A3409;font-family:inherit}',
  '.reason{margin:0;font-size:13px}',
  '.dark{background:#1B1D21;color:#F4F5F7;border-color:#1B1D21}.dark .hint{font-size:12px;color:#B9BEC9}',
  '#material{background:#2A2D33;border-radius:8px;padding:14px;max-height:480px;overflow:auto;white-space:pre-wrap;font-family:ui-monospace,Menlo,monospace;font-size:12.5px;margin:8px 0 0}',
  'button{font:inherit;font-size:13px;min-height:36px;padding:6px 14px;border-radius:6px;border:1px solid #B9BEC9;background:#2A2D33;color:#F4F5F7;cursor:pointer}'
].join('');

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.feature || !args.request || !args.repo || !args.started || !args.out) fail('使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --request <依頼の文> --repo <フォルダ> --started <開始日時> --out <HTML>');
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const items = readJson(args.dir, '記載の一覧.json');
const verdicts = new Map(readJson(args.dir, '判定の結果.json').map((entry) => [String(entry.id), entry]));
const extras = readJson(args.dir, '基本設計に無い仕様.json');
const unreadableQuotes = [], quotes = new Map(readJson(args.dir, '引用の場所.json').filter((entry) => entry.kind !== '読めない資料' || !unreadableQuotes.push(entry.file)).map((entry) => [String(entry.owner) + '/' + entry.kind, cut(args.repo, entry)]));
const byId = new Map(viewpoints.map((viewpoint) => [String(viewpoint.id), viewpoint]));
const viewpointOf = (id) => byId.get(String(id)) || { area: '', deliverable: '', element: String(id) };
const label = (id) => { const viewpoint = viewpointOf(id); return viewpoint.area + ' / ' + viewpoint.deliverable + ' / ' + String(viewpoint.element).split(': ')[0]; };
const deliverable = (id) => { const viewpoint = viewpointOf(id); return viewpoint.area + ' / ' + viewpoint.deliverable; };
const decided = items.map((item) => {
  const detailed = quotes.get(String(item.id) + '/詳細設計');
  const result = decide(item, verdicts.get(String(item.id)), detailed, quotes.get(String(item.id) + '/決定の記録'));
  return Object.assign({ item: item, detailed: item.state === CUT ? detailed : undefined }, result);
});
const itemDiffs = decided.filter((entry) => entry.verdict === RANK[0]).map((entry) => ({
  id: entry.item.id, viewpoint: entry.item.viewpoint, label: label(entry.item.viewpoint), kind: entry.detailed && entry.detailed.state === CUT ? KINDS[1] : KINDS[0],
  severity: entry.severity, basic: entry.item, detailed: entry.detailed && entry.detailed.state === CUT ? entry.detailed : null, reason: entry.reason
}));
const extraDiffs = extras.map((extra) => {
  const quote = quotes.get(String(extra.id) + '/基本設計に無い仕様');
  const note = !quote ? '(詳細設計の場所がない)' : quote.state !== CUT ? '(詳細設計の原文を切り出せない: ' + quote.reason + ')' : '';
  return { id: extra.id, viewpoint: extra.viewpoint, label: label(extra.viewpoint), kind: KINDS[2], severity: 'なし', basic: null, detailed: quote && quote.state === CUT ? quote : null, reason: extra.searched + note };
});
const bySeverity = (value) => itemDiffs.filter((diff) => diff.severity === value);
const diffs = SEVERITIES.flatMap(bySeverity).concat(extraDiffs);
const matched = decided.filter((entry) => entry.verdict === RANK[4]);
const humans = decided.filter((entry) => NEEDS_DECISION.includes(entry.verdict));
const unknowns = decided.filter((entry) => entry.verdict === RANK[2]);
const kindCount = (kind) => diffs.filter((diff) => diff.kind === kind).length;
const verdictText = diffs.length === 0 && unknowns.length === 0 ? '完全一致' : '不一致 ' + diffs.length + ' 件' + (diffs.length === 0 ? '(確かめられない ' + unknowns.length + ' 件)' : '');
const verdictNote = '基本設計の仕様 ' + items.length + ' 件: 一致 ' + matched.length + ' 件、不一致 ' + itemDiffs.length + ' 件、人の決定 ' + humans.length + ' 件、確かめられない ' + unknowns.length + ' 件。ほかに、詳細設計にだけある仕様 ' + extraDiffs.length + ' 件';
const cards = [
  card('結果', diffs.length + unknowns.length, verdictText, verdictNote, diffs.length || unknowns.length ? 'ng' : 'ok'),
  card('一致', matched.length, matched.length + ' 件', '人の決定 ' + humans.length + ' 件、確かめられない ' + unknowns.length + ' 件は別に数える', 'ok'),
  card('不一致', diffs.length, diffs.length + ' 件', KINDS.map((kind) => kind + ' ' + kindCount(kind) + ' 件').join('、'), diffs.length ? 'ng' : 'ok')
].join('');
const names = [...new Set(decided.map((entry) => deliverable(entry.item.viewpoint)).concat(extraDiffs.map((diff) => deliverable(diff.viewpoint))))];
const countRow = (name, rows) => {
  const own = (list) => list.filter((entry) => deliverable(entry.item ? entry.item.viewpoint : entry.viewpoint) === name);
  const basic = own(decided).length;
  const detailed = own(decided).filter((entry) => entry.detailed && entry.detailed.state === CUT).length + own(extraDiffs).length;
  const values = [basic, detailed, own(matched).length, own(itemDiffs).length + own(extraDiffs).length, own(humans).length, own(unknowns).length];
  rows.push(values);
  return '<tr class="count" data-name="' + esc(name) + '" data-values="' + values.join(',') + '">' + cell(name) + values.map(cell).join('') + '</tr>';
};
const totals = [];
const countRows = names.map((name) => countRow(name, totals));
const sum = [0, 1, 2, 3, 4, 5].map((index) => totals.reduce((total, values) => total + values[index], 0));
const countTable = '<div class="scroll"><table><thead><tr><th>工程成果物</th><th>基本設計の仕様</th><th>詳細設計の仕様</th><th>一致</th><th>不一致</th><th>人の決定</th><th>確かめられない</th></tr></thead><tbody>'
  + countRows.join('') + '<tr class="total" data-values="' + sum.join(',') + '">' + cell('合計') + sum.map(cell).join('') + '</tr></tbody></table></div>';
const unique = (list) => [...new Set(list)];
const basicFiles = unique(viewpoints.flatMap((viewpoint) => (viewpoint.basic || []).filter((entry) => entry.readable !== false).map((entry) => entry.file)));
const detailedFiles = unique(viewpoints.flatMap((viewpoint) => (viewpoint.detailed || []).filter((entry) => entry.readable !== false).map((entry) => entry.file)));
const decisionFiles = unique([...quotes.values()].filter((entry) => entry.kind === '決定の記録').map((entry) => entry.file));
const unreadableFiles = unique(viewpoints.flatMap((viewpoint) => [].concat(viewpoint.basic || [], viewpoint.detailed || []).filter((entry) => entry.readable === false).map((entry) => entry.file)).concat(unreadableQuotes));
const started = String(args.started).replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})$/, '$1 $2:$3');
const meta = (name, value) => '<div class="meta"><span>' + esc(name) + '</span><span>' + esc(value) + '</span></div>';
const humanRows = humans.map((entry) => '<article class="human" data-id="' + esc(entry.item.id) + '" data-verdict="' + esc(entry.verdict) + '"><div class="tags"><span class="tag kind">' + esc(entry.verdict) + '</span><span class="viewpoint">' + esc(label(entry.item.viewpoint)) + '</span></div>'
  + '<div class="pair"><div class="side"><span class="where">基本設計 ' + esc(place(entry.item)) + '</span>' + source('基本設計', entry.item) + '</div><div class="side"><span class="where">決定の記録 ' + esc(place(entry.decision)) + '</span>' + source('決定の記録', entry.decision) + '</div></div>'
  + '<p class="reason">理由: ' + esc(entry.reason) + '</p></article>').join('');
const unknownRows = unknowns.map((entry) => '<article class="unknown" data-id="' + esc(entry.item.id) + '"><div class="tags"><span class="viewpoint">' + esc(label(entry.item.viewpoint)) + '</span></div><span class="where">基本設計 ' + esc(place(entry.item)) + '</span>' + source('基本設計', entry.item) + '<p class="reason">理由: ' + esc(entry.reason) + '</p></article>').join('');
const header = ['機能: ' + args.feature, '基本設計の資料: ' + (basicFiles.join('、') || 'なし'), '詳細設計の資料: ' + (detailedFiles.join('、') || 'なし'), ''];
const materialText = header.concat(diffs.length ? diffs.map(material) : ['差分はない']).join('\n');
const html = [
  '<!doctype html>',
  '<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせレポート</title>',
  '<style>' + CSS + '</style>',
  '</head><body><main>',
  '<h1>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせレポート</h1>',
  '<section><h2>突き合わせの条件とインプット</h2><div class="grid">' + meta('ユーザーが指定した機能', args.feature) + meta('調べたリポジトリ', args.repo) + meta('突き合わせた日時', started) + '</div>',
  '<div class="meta" style="margin-top:12px"><span>依頼の文</span><p class="request">' + esc(args.request) + '</p><details class="full"><summary>依頼の文の全文を見る</summary><pre>' + esc(args.request) + '</pre></details></div>',
  '<div class="grid" style="margin-top:12px">' + list('基本設計としてインプットした資料', '基本設計', basicFiles) + list('詳細設計としてインプットした資料', '詳細設計', detailedFiles) + list('決定の記録', '決定の記録', decisionFiles) + list('読めなかった資料', '読めない', unreadableFiles) + '</div>',
  '<p class="meta" style="margin:12px 0 0"><span>観点の出どころ: IPA「機能要件の合意形成ガイド」(2010 年)の構成要素。詳細設計で引き継ぐ先は、ガイドに元がないので、基本設計の構成要素から組み立てた値。</span></p></section>',
  '<section><h2>ひと目で分かる結果</h2><div class="cards">' + cards + '</div></section>',
  '<section><h2>仕様の件数と差分の件数</h2>' + countTable + '</section>',
  '<section><h2>差分の一覧</h2>' + (diffs.length ? SEVERITIES.map((value) => group(value, value, bySeverity(value), value === SEVERITIES.find((name) => bySeverity(name).length))).join('') + group('基本設計に無い', '基本設計に無い', extraDiffs, !itemDiffs.length) : '<p>差分はない。</p>') + '</section>',
  '<section><h2>人の決定で違っている仕様</h2>' + (humans.length ? '<details class="group" data-group="人の決定"><summary>' + humans.length + ' 件(不一致には数えない)</summary>' + humanRows + '</details>' : '<p>なし</p>') + '</section>',
  '<section><h2>確かめられなかった仕様</h2>' + (unknowns.length ? '<details class="group" data-group="確かめられない"><summary>' + unknowns.length + ' 件</summary>' + unknownRows + '</details>' : '<p>なし</p>') + '</section>',
  '<section class="dark"><h2>AI に渡す材料</h2><p class="hint">この枠をそのまま AI に渡すと、詳細設計書の直しの材料になります。直すかどうかは、人が決めます。</p><button type="button" onclick="navigator.clipboard.writeText(document.getElementById(\'material\').textContent)">材料をコピーする</button><pre id="material">' + esc(materialText) + '</pre></section>',
  '</main></body></html>',
  ''
].join('\n');
try {
  fs.writeFileSync(args.out, html);
} catch (error) {
  fail('結果の HTML を書けない: ' + args.out);
}
