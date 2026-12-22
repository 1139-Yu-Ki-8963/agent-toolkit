#!/usr/bin/env node
// 一時フォルダの 5 つの JSON から、詳細設計と決定の記録の原文を切り出し、突き合わせのレポートの HTML を書く。
// 章は、突き合わせの条件とインプット、ひと目で分かる結果、仕様の件数と差分の件数、差分の一覧、確かめられなかった仕様、AI に渡す材料の 6 つ。
// 使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --request <依頼の文> --repo <リポジトリのフォルダ> --started <開始日時> --out <書く HTML> [--specified-basic <指定した基本設計の資料>] [--specified-detailed <指定した詳細設計の資料>] [--specified-decision <指定した決定の記録>]
// 終了コード: 0 正常、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const RANK = ['不一致', '判定できない', '一致'];
const SEVERITIES = ['重大', '中', '軽'];
const CUT = '切り出せた';
const KINDS = ['詳細設計に無い', '内容が違う', '基本設計に無い'];
const NONE = '観点なし';
const SIDES = ['基本設計', '詳細設計', '共通'];
const UNKNOWN_KINDS = ['基本設計', '詳細設計にだけある仕様'];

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

function nfc(text) {
  return String(text == null ? '' : text).normalize('NFC');
}

function named(file, feature) {
  return path.parse(nfc(file)).name.includes(nfc(feature));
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
  if (!entry.phrase || !squash(text).includes(squash(entry.phrase))) return Object.assign(result, { reason: '突き合わせる語句「' + entry.phrase + '」が ' + start + '〜' + end + ' 行目にない' });
  return Object.assign(result, { state: CUT, text: text });
}

function esc(text) {
  return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function place(entry) {
  return entry && entry.file ? entry.file + ' の ' + entry.start + '〜' + entry.end + ' 行目' : 'なし';
}

// 画面に出す場所は、フォルダを除いたファイルの名前にする。フォルダ付きの場所は、data-file と「詳しい記録」の中に出す
function shown(entry) {
  return entry && entry.file ? path.basename(entry.file) + ' の ' + entry.start + '〜' + entry.end + ' 行目' : 'なし';
}

function source(kind, entry) {
  if (!entry || entry.state !== CUT) return '<pre class="source" data-kind="' + esc(kind) + '"></pre>';
  return '<pre class="source" data-kind="' + esc(kind) + '" data-file="' + esc(entry.file) + '" data-start="' + esc(entry.start) + '" data-end="' + esc(entry.end) + '">' + esc(entry.text) + '</pre>';
}

function distinct(entries) {
  return [...new Map(entries.map((entry) => [[entry.file, entry.start, entry.end].join('|'), entry])).values()];
}

function decide(item, verdict, detailedQuotes, decisionQuotes) {
  const detailedList = distinct(detailedQuotes);
  const decisionList = distinct(decisionQuotes);
  const unknown = (reason) => ({ verdict: '判定できない', severity: 'なし', reason: reason, detailedAll: [], decisionAll: [] });
  if (item.state !== CUT) return unknown(item.reason);
  if (!verdict) return unknown('判定の結果がない');
  if (!RANK.includes(verdict.verdict)) fail('判定の結果.json の判定の値が 3 つの区分にない: ' + verdict.verdict);
  if (verdict.verdict === RANK[0] && !SEVERITIES.includes(verdict.severity)) fail('判定の結果.json の重さの値が重大、中、軽にない: ' + verdict.severity);
  const broken = detailedList.find((entry) => entry.state !== CUT);
  if (broken) return unknown('詳細設計の場所 ' + place(broken) + ' を切り出せない(' + broken.reason + ')');
  const differs = verdict.verdict === RANK[0];
  const records = differs ? decisionList.filter((entry) => entry.state === CUT) : [];
  const notes = differs ? decisionList.filter((entry) => entry.state !== CUT).map((entry) => '(決定の記録の場所 ' + place(entry) + ' を切り出せない: ' + entry.reason + ')').join('') : '';
  return { verdict: verdict.verdict, severity: differs ? verdict.severity : 'なし', reason: verdict.reason + notes, detailedAll: detailedList, decisionAll: records };
}

function list(title, kind, files, emptyText) {
  const items = files.length ? files.map((file) => '<li>' + esc(file) + '</li>').join('') : '<li>' + esc(emptyText || 'なし') + '</li>';
  return '<div class="box"><h3>' + esc(title) + '(' + files.length + ')</h3><details class="full"><summary>詳しい記録</summary><ul class="files" data-kind="' + esc(kind) + '" data-count="' + files.length + '">' + items + '</ul></details></div>';
}

function card(kind, value, text, note, tone) {
  return '<div class="card ' + tone + '"><span class="label">' + esc(kind) + '</span><span class="value" data-kind="' + esc(kind) + '" data-value="' + value + '">' + esc(text) + '</span><span class="note">' + esc(note) + '</span></div>';
}

function cell(text) {
  return '<td>' + esc(text) + '</td>';
}

function diffBlock(diff) {
  const tag = diff.severity === 'なし' ? '' : '<span class="tag sev">' + esc(diff.severity) + '</span>';
  const decided = diff.decisionAll.length ? '<span class="tag note">決定の記録あり</span>' : '';
  const record = decisionsOf(diff).map((entry) => '<div class="side"><span class="where">決定の記録 ' + esc(shown(entry)) + '</span>' + source('決定の記録', entry) + '</div>').join('');
  const detailedSides = detailedOf(diff).map((entry) => '<div class="side"><span class="where">詳細設計 ' + esc(shown(entry)) + '</span>' + source('詳細設計', entry) + '</div>').join('');
  return '<article class="diff" data-id="' + esc(diff.id) + '" data-items="' + esc(diff.items.join(',')) + '" data-kind="' + esc(diff.kind) + '" data-severity="' + esc(diff.severity) + '">'
    + '<div class="tags">' + tag + '<span class="tag kind">' + esc(diff.kind) + '</span>' + decided + '<span class="viewpoint">' + esc(diff.labels.join('、')) + '</span></div>'
    + '<div class="pair"><div class="side"><span class="where">基本設計 ' + esc(shown(diff.basic)) + '</span>' + source('基本設計', diff.basic) + '</div>'
    + detailedSides + record + '</div>'
    + '<p class="reason">理由: ' + esc(diff.reason) + '</p></article>';
}

function group(title, kind, diffs, open) {
  if (!diffs.length) return '';
  return '<details class="group" data-group="' + esc(kind) + '"' + (open ? ' open' : '') + '><summary>' + esc(title) + '(' + diffs.length + ' 件)</summary>' + diffs.map(diffBlock).join('') + '</details>';
}

function material(diff, index) {
  const lines = ['- 番号: ' + (index + 1), '  種類: ' + diff.kind, '  重さ: ' + diff.severity, '  観点: ' + diff.labels.join('、')];
  lines.push('  基本設計: ' + (diff.basic && diff.basic.state === CUT ? place(diff.basic) + '「' + diff.basic.text.replace(/\n/g, ' / ') + '」' : 'なし'));
  const quoted = (entry) => place(entry) + '「' + entry.text.replace(/\n/g, ' / ') + '」';
  const found = detailedOf(diff).filter((entry) => entry && entry.state === CUT);
  lines.push('  詳細設計: ' + (found.length ? found.map(quoted).join('、') : 'なし'));
  lines.push('  決定の記録: ' + (decisionsOf(diff).length ? decisionsOf(diff).map(quoted).join('、') : 'なし'));
  lines.push('  理由: ' + diff.reason);
  return lines.join('\n');
}

function detailedOf(diff) {
  return diff.detailedAll.length ? diff.detailedAll : [null];
}

function decisionsOf(diff) {
  return diff.decisionAll;
}

// 共通の見た目(skill-output.css の全文)を、<style> の先頭に入れる。外のファイルを読まない 1 ファイルの HTML にするため
const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8');
// 明るい表示と暗い表示の切り替えのボタン(skill-output-theme.js の全文)を、<head> の中の </style> のあとに入れる。外のファイルを読まない 1 ファイルの HTML にするため
const SO_JS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output-theme.js'), 'utf8');

// このスキルの CSS は、並び(幅、格子、表示の切り替え)だけとし、色、文字の大きさ、角、余白は var(--so-…) で書く
const CSS = SO_CSS + [
  '*{box-sizing:border-box}',
  'body{overflow-wrap:anywhere}',
  'main{max-width:1180px;margin:0 auto;padding:var(--so-space-3xl) var(--so-space-lg) var(--so-space-3xl);display:flex;flex-direction:column;gap:var(--so-space-xl)}',
  'h1{margin:0}h2{margin:0 0 var(--so-space-md)}h3{margin:0 0 var(--so-space-xs)}',
  'section{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-xl);min-width:0}',
  '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:var(--so-space-md)}',
  '.meta{display:flex;flex-direction:column;gap:var(--so-space-2xs);min-width:0}.meta span:first-child{font-size:var(--so-text-caption);color:var(--so-sub)}',
  '.request{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;margin:0}',
  'details.full summary{cursor:pointer;font-size:var(--so-text-caption);color:var(--so-accent)}details.full pre{max-height:240px;overflow:auto;white-space:pre-wrap;margin:var(--so-space-xs) 0 0;font-family:inherit}',
  '.box{border-top:1px solid var(--so-line-row);padding:var(--so-space-md) 0 0;min-width:0}',
  '.files{margin:0;padding-left:var(--so-space-xl);max-height:200px;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}',
  '.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--so-space-md)}',
  '.card{background:var(--so-th);border-radius:var(--so-radius-md);padding:var(--so-space-lg) var(--so-space-xl);display:flex;flex-direction:column;gap:var(--so-space-xs);min-width:0}',
  '.card .label{font-size:var(--so-text-caption);color:var(--so-sub)}.card .value{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:var(--so-leading-h1)}.card .note{font-size:var(--so-text-caption);color:var(--so-sub)}',
  '.card.ok .value{color:var(--so-accent)}.card.ng{background:var(--so-fix-bg)}.card.ng .value{color:var(--so-fix)}',
  '.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:560px;font-size:var(--so-text-menu)}',
  'th,td{padding:var(--so-space-sm) var(--so-space-md);border-top:1px solid var(--so-line-row);text-align:right;vertical-align:top}th{background:var(--so-th);color:var(--so-sub);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);white-space:nowrap}th:first-child,td:first-child{text-align:left}',
  'tr.total td{font-weight:var(--so-weight-h3)}',
  'details.group{border-top:1px solid var(--so-line-row);padding:var(--so-space-sm) 0;margin-top:var(--so-space-sm)}details.group summary{cursor:pointer;font-weight:var(--so-weight-h3)}',
  '.diff,.unknown{border-top:1px solid var(--so-line);padding:var(--so-space-md) 0;display:flex;flex-direction:column;gap:var(--so-space-sm);min-width:0}',
  '.tags{display:flex;flex-wrap:wrap;gap:var(--so-space-xs);align-items:center}.tag{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);padding:var(--so-space-2xs) var(--so-space-md)}',
  '.tag.sev{background:var(--so-fix-bg);color:var(--so-fix)}.tag.kind{background:var(--so-warn-bg);color:var(--so-warn)}.tag.note{background:var(--so-accent-soft);color:var(--so-accent)}.viewpoint{font-weight:var(--so-weight-h3);font-size:var(--so-text-menu)}',
  '.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:var(--so-space-sm)}',
  '.side{background:var(--so-th);border-radius:var(--so-radius-sm);padding:var(--so-space-sm);min-width:0}.where{display:block;font-size:var(--so-text-caption);color:var(--so-sub)}',
  'pre.source{margin:var(--so-space-xs) 0 0;white-space:pre-wrap;max-height:180px;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}',
  'pre.source:empty::after{content:"該当する記載なし";color:var(--so-warn);font-family:inherit}',
  '.reason{margin:0;font-size:var(--so-text-caption)}',
  '.dark .hint{font-size:var(--so-text-caption);color:var(--so-sub)}',
  '#material{background:var(--so-code);border-radius:var(--so-radius-sm);padding:var(--so-space-md);max-height:480px;overflow:auto;white-space:pre-wrap;font-family:var(--so-mono);font-size:var(--so-text-caption);margin:var(--so-space-sm) 0 0}',
  'button{font:inherit;font-size:var(--so-text-body);min-height:44px;padding:0 var(--so-space-xl);border-radius:var(--so-radius-sm);border:1px solid var(--so-line);background:var(--so-th);color:var(--so-fg);cursor:pointer}'
].join('');

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.feature || !args.request || !args.repo || !args.started || !args.out) fail('使い方: node render-html.js --dir <一時フォルダ> --feature <機能の名前> --request <依頼の文> --repo <フォルダ> --started <開始日時> --out <HTML>');
const viewpoints = readJson(args.dir, '観点と資料の場所.json');
const items = readJson(args.dir, '記載の一覧.json');
const verdicts = new Map(readJson(args.dir, '判定の結果.json').map((entry) => [String(entry.id), entry]));
const extras = readJson(args.dir, '基本設計に無い仕様.json');
const unreadables = [], quotes = new Map();
for (const entry of readJson(args.dir, '引用の場所.json')) {
  if (entry.kind === '読めない資料') { unreadables.push(entry); continue; }
  const key = String(entry.owner) + '/' + entry.kind;
  quotes.set(key, (quotes.get(key) || []).concat([cut(args.repo, entry)]));
}
const quotesOf = (owner, kind) => quotes.get(String(owner) + '/' + kind) || [];
const wrongSide = unreadables.find((entry) => !SIDES.includes(entry.side));
if (wrongSide) fail('引用の場所.json の読めない資料 ' + wrongSide.file + ' の side が基本設計、詳細設計、共通のどれでもない: ' + wrongSide.side);
const unreadableQuotes = unreadables.map((entry) => entry.file);
const assigned = new Set(viewpoints.flatMap((viewpoint) => [].concat(viewpoint.basic || [], viewpoint.detailed || [])).filter((entry) => entry.readable === false).map((entry) => nfc(entry.file)));
const sharedBlockers = unreadables.filter((entry) => !assigned.has(nfc(entry.file)) && ((entry.side !== SIDES[1] && named(entry.file, args.feature)) || (entry.specified === true && entry.side === SIDES[0]))).map((entry) => entry.file);
const byId = new Map(viewpoints.map((viewpoint) => [String(viewpoint.id), viewpoint]));
const viewpointOf = (id) => byId.get(String(id)) || { area: '', deliverable: '', element: String(id) };
const label = (id) => { if (String(id) === '') return NONE; const viewpoint = viewpointOf(id); return viewpoint.area + ' / ' + viewpoint.deliverable + ' / ' + String(viewpoint.element).split(': ')[0]; };
const deliverable = (id) => { if (String(id) === '') return NONE; const viewpoint = viewpointOf(id); return viewpoint.area + ' / ' + viewpoint.deliverable; };
const itemViewpoints = (item) => Array.isArray(item.viewpoints) ? item.viewpoints.map(String) : item.viewpoint ? [String(item.viewpoint)] : [];
const blockersOf = (id) => [...new Set((viewpointOf(id).basic || []).filter((entry) => entry.readable === false).map((entry) => entry.file).concat(sharedBlockers))];
const extraViewpoints = (extra) => Array.isArray(extra.viewpoints) && extra.viewpoints.length ? extra.viewpoints.map(String) : [String(extra.viewpoint)];
const specs = items.map((item) => {
  const result = decide(item, verdicts.get(String(item.id)), quotesOf(item.id, '詳細設計'), quotesOf(item.id, '決定の記録'));
  const ids = itemViewpoints(item);
  return Object.assign({ id: item.id, items: [item.id], viewpoints: ids, labels: ids.length ? ids.map(label) : [NONE], deliverable: deliverable(ids[0] || ''), basic: item }, result);
});
const itemDiffs = specs.filter((spec) => spec.verdict === RANK[0]).map((spec) => Object.assign(spec, { kind: spec.detailedAll.length ? KINDS[1] : KINDS[0] }));
const extraSpecs = extras.map((extra) => {
  const quote = quotesOf(extra.id, '基本設計に無い仕様')[0];
  const note = !quote ? '(詳細設計の場所がない)' : quote.state !== CUT ? '(詳細設計の原文を切り出せない: ' + quote.reason + ')' : '';
  const ids = extraViewpoints(extra);
  const perViewpoint = ids.map((id) => ({ id: id, files: blockersOf(id) }));
  const whole = perViewpoint.every((entry) => entry.files.length > 0);
  const blockers = whole ? [...new Set(perViewpoint.flatMap((entry) => entry.files))] : [];
  const lead = whole ? '基本設計の資料 ' + blockers.join('、') + ' を読めないので、基本設計に元の記載があるかを確かめられない。' : '';
  const partial = whole ? '' : perViewpoint.filter((entry) => entry.files.length > 0).map((entry) => '(観点 ' + label(entry.id) + ' の基本設計の資料 ' + entry.files.join('、') + ' を読めないので、その観点では基本設計に元の記載があるかを確かめられない)').join('');
  return { id: extra.id, items: [extra.id], viewpoints: ids, labels: ids.map(label), deliverable: deliverable(ids[0]), kind: KINDS[2], severity: 'なし', basic: null, detailedAll: quote && quote.state === CUT ? [quote] : [], decisionAll: quotesOf(extra.id, '決定の記録').filter((entry) => entry.state === CUT), reason: lead + extra.searched + note + partial, blocked: whole };
});
const extraDiffs = extraSpecs.filter((spec) => !spec.blocked);
const extraUnknowns = extraSpecs.filter((spec) => spec.blocked);
const bySeverity = (value) => itemDiffs.filter((diff) => diff.severity === value);
const diffs = SEVERITIES.flatMap(bySeverity).concat(extraDiffs);
const matched = specs.filter((spec) => spec.verdict === RANK[2]);
const unknowns = specs.filter((spec) => spec.verdict === RANK[1]);
const allUnknowns = unknowns.concat(extraUnknowns);
const kindCount = (kind) => diffs.filter((diff) => diff.kind === kind).length;
const recorded = diffs.filter((diff) => diff.decisionAll.length).length;
const verdictText = diffs.length === 0 && allUnknowns.length === 0 ? '完全一致' : '不一致 ' + diffs.length + ' 件' + (diffs.length === 0 ? '(確かめられない ' + allUnknowns.length + ' 件)' : '');
const verdictNote = '基本設計の仕様 ' + specs.length + ' 件: 一致 ' + matched.length + ' 件、不一致 ' + itemDiffs.length + ' 件、確かめられない ' + unknowns.length + ' 件。ほかに、詳細設計にだけある仕様 ' + extraSpecs.length + ' 件: 基本設計に無い ' + extraDiffs.length + ' 件、確かめられない ' + extraUnknowns.length + ' 件';
const cards = [
  card('結果', diffs.length + allUnknowns.length, verdictText, verdictNote, diffs.length || allUnknowns.length ? 'ng' : 'ok'),
  card('一致', matched.length, matched.length + ' 件', '確かめられない ' + allUnknowns.length + ' 件は別に数える', 'ok'),
  card('不一致', diffs.length, diffs.length + ' 件', KINDS.map((kind) => kind + ' ' + kindCount(kind) + ' 件').join('、') + '。決定の記録あり ' + recorded + ' 件(種類を問わない)', diffs.length ? 'ng' : 'ok')
].join('');
const names = [...new Set(specs.map((spec) => spec.deliverable).concat(extraSpecs.map((spec) => spec.deliverable)))];
const countRow = (name, rows) => {
  const own = (list) => list.filter((entry) => entry.deliverable === name);
  const values = [own(specs).length, own(matched).length, own(itemDiffs).length + own(extraDiffs).length, own(unknowns).length + own(extraUnknowns).length];
  rows.push(values);
  return '<tr class="count" data-name="' + esc(name) + '" data-values="' + values.join(',') + '">' + cell(name) + values.map(cell).join('') + '</tr>';
};
const totals = [];
const countRows = names.map((name) => countRow(name, totals));
const sum = [0, 1, 2, 3].map((index) => totals.reduce((total, values) => total + values[index], 0));
const countTable = '<div class="scroll"><table><thead><tr><th>工程成果物</th><th>基本設計の仕様</th><th>一致</th><th>不一致</th><th>確かめられない</th></tr></thead><tbody>'
  + countRows.join('') + '<tr class="total" data-values="' + sum.join(',') + '">' + cell('合計') + sum.map(cell).join('') + '</tr></tbody></table></div>';
const unique = (list) => [...new Set(list)];
const basicFiles = unique(viewpoints.flatMap((viewpoint) => (viewpoint.basic || []).filter((entry) => entry.readable !== false).map((entry) => entry.file)).concat(items.map((item) => item.file)));
const detailedFiles = unique(viewpoints.flatMap((viewpoint) => (viewpoint.detailed || []).filter((entry) => entry.readable !== false).map((entry) => entry.file)));
const decisionFiles = unique(diffs.flatMap((diff) => decisionsOf(diff).map((entry) => entry.file)));
const unreadableFiles = unique(viewpoints.flatMap((viewpoint) => [].concat(viewpoint.basic || [], viewpoint.detailed || []).filter((entry) => entry.readable === false).map((entry) => entry.file)).concat(unreadableQuotes));
const started = String(args.started).replace(/^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})$/, '$1 $2:$3');
const meta = (name, value) => '<div class="meta"><span>' + esc(name) + '</span><span>' + esc(value) + '</span></div>';
const specifiedParts = [['基本設計', args['specified-basic']], ['詳細設計', args['specified-detailed']], ['決定の記録', args['specified-decision']]];
const specified = specifiedParts.some((part) => part[1]);
const NOT_READ = '依頼で指定していないので、読んでいない';
const specifiedText = specified ? specifiedParts.map((part) => part[0] + ': ' + (part[1] || 'なし(' + NOT_READ + ')')).join(' / ') : 'なし(リポジトリから資料を探した)';
const unknownSide = (spec) => spec.basic ? '<span class="where">基本設計 ' + esc(shown(spec.basic)) + '</span>' + source('基本設計', spec.basic) : '<span class="where">詳細設計 ' + esc(shown(spec.detailedAll[0])) + '</span>' + source('詳細設計', spec.detailedAll[0]);
const unknownRows = allUnknowns.map((spec) => '<article class="unknown" data-id="' + esc(spec.id) + '" data-items="' + esc(spec.items.join(',')) + '" data-kind="' + (spec.basic ? UNKNOWN_KINDS[0] : UNKNOWN_KINDS[1]) + '"><div class="tags"><span class="viewpoint">' + esc(spec.labels.join('、')) + '</span></div>' + unknownSide(spec) + '<p class="reason">理由: ' + esc(spec.reason) + '</p></article>').join('');
const header = ['機能: ' + args.feature, '基本設計の資料: ' + (basicFiles.join('、') || 'なし'), '詳細設計の資料: ' + (detailedFiles.join('、') || 'なし'), ''];
const materialText = header.concat(diffs.length ? diffs.map(material) : ['差分はない']).join('\n');
const html = [
  '<!doctype html>',
  '<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせレポート</title>',
  '<style>' + CSS + '</style>',
  '<script>' + SO_JS + '</script>',
  '</head><body><main>',
  '<section><h1>' + esc(args.feature) + 'の基本設計と詳細設計の突き合わせレポート</h1><h2>突き合わせの条件とインプット</h2><div class="grid">' + meta('ユーザーが指定した機能', args.feature) + meta('調べたリポジトリ', args.repo) + meta('突き合わせた日時', started) + meta('依頼で指定した資料', specifiedText) + '</div>',
  '<div class="meta" style="margin-top:var(--so-space-md)"><span>依頼の文</span><p class="request">' + esc(args.request) + '</p><details class="full"><summary>依頼の文の全文を見る</summary><pre>' + esc(args.request) + '</pre></details></div>',
  '<div class="grid" style="margin-top:var(--so-space-md)">' + list('基本設計としてインプットした資料', '基本設計', basicFiles) + list('詳細設計としてインプットした資料', '詳細設計', detailedFiles) + list('決定の記録', '決定の記録', decisionFiles, specified && !args['specified-decision'] ? NOT_READ : 'なし') + list('読めなかった資料', '読めない', unreadableFiles) + '</div>',
  '<p class="meta" style="margin:var(--so-space-md) 0 0"><span>観点の出どころ: IPA「機能要件の合意形成ガイド」(2010 年)の構成要素。詳細設計で引き継ぐ先は、ガイドに元がないので、基本設計の構成要素から組み立てた値。記載は、基本設計の資料の見出しと空行を除く行を、表は 1 行、箇条書きは 1 項目、文は 1 段落ごとに切り出したもので、1 件ずつ数える。観点は見出しの範囲で付け、どの観点の見出しの範囲にも入らない記載は「観点なし」とする。</span></p></section>',
  '<section><h2>ひと目で分かる結果</h2><div class="cards">' + cards + '</div></section>',
  '<section><h2>仕様の件数と差分の件数</h2>' + countTable + '</section>',
  '<section><h2>差分の一覧</h2>' + (diffs.length ? SEVERITIES.map((value) => group(value, value, bySeverity(value), value === SEVERITIES.find((name) => bySeverity(name).length))).join('') + group('基本設計に無い', '基本設計に無い', extraDiffs, !itemDiffs.length) : '<p>差分はない。</p>') + '</section>',
  '<section><h2>確かめられなかった仕様</h2>' + (allUnknowns.length ? '<details class="group" data-group="確かめられない"><summary>' + allUnknowns.length + ' 件</summary>' + unknownRows + '</details>' : '<p>なし</p>') + '</section>',
  '<section class="dark"><h2>AI に渡す材料</h2><p class="hint">この枠をそのまま AI に渡すと、詳細設計書の直しの材料になります。直すかどうかは、人が決めます。</p><button type="button" onclick="navigator.clipboard.writeText(document.getElementById(\'material\').textContent)">材料をコピーする</button><details class="full"><summary>詳しい記録</summary><pre id="material">' + esc(materialText) + '</pre></details></section>',
  '</main></body></html>',
  ''
].join('\n');
try {
  fs.writeFileSync(args.out, html);
} catch (error) {
  fail('結果の HTML を書けない: ' + args.out);
}
