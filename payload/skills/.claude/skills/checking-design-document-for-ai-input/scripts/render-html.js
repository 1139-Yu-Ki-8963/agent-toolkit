#!/usr/bin/env node
// 目的: 点検の結果の JSON 1 本から、出力先のフォルダに、4 つの画面を持つ 1 ファイルの HTML を書く。原文は、元の設計書から切り出す。
// 引数: "<点検の結果の JSON のパス>" "<出力先のフォルダ>"
// 読むもの: <点検の結果の JSON のパス>、JSON が指す設計書、assets/skill-output.css、assets/skill-output-theme.js
// 書くもの: <出力先のフォルダ>/AIへの入力の点検の結果-<YYYYMMDD-HHMMSS>.html
// 終了コード: 0 は書けた(標準出力に「書いた:」)。2 は引数の誤りか、JSON か設計書を読めないか形が違うか、HTML を書けない(標準エラーに理由)
'use strict';
const fs = require('fs');
const path = require('path');

const CATEGORIES = ['不足', '曖昧', '矛盾', '推測依存'];
const MARKS = ['○', '△', '×', '判定できない'];
const NO_TEXT = 'なし(書かれていない)';

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(2); }
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const OPEN = '（(「『【［[';
const CLOSE = '）)」』】］]';

function splitSentences(s) {
  const parts = [];
  let cur = '';
  let depth = 0;
  for (const c of s) {
    cur += c;
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c) && depth > 0) depth--;
    else if (c === '。' && depth === 0) { parts.push(cur); cur = ''; }
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function statementLines(text) {
  const set = new Set();
  let fence = false;
  text.split(/\r?\n/).forEach((l, i) => {
    if (/^\s*```/.test(l)) { fence = !fence; return; }
    if (fence || !l.trim() || /^\s*#/.test(l) || /^\s*\|[\s:|-]+\|\s*$/.test(l)) return;
    set.add(i + 1);
  });
  return set;
}

function parseLines(spec) {
  const set = new Set();
  for (const p of String(spec || '').split(',').map(x => x.trim()).filter(Boolean)) {
    const m = p.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return null;
    for (let n = +m[1]; n <= +(m[2] || m[1]); n++) set.add(n);
  }
  return set;
}

function extractQuote(text, line, endLine, sentence) {
  const lines = text.split(/\r?\n/);
  const last = endLine || line;
  if (!Number.isInteger(line) || line < 1 || last < line || last > lines.length) return null;
  if (/^\s*\|/.test(lines[line - 1])) return lines[line - 1].trim();
  const joined = lines.slice(line - 1, last).map(l => l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').trim()).join('');
  const parts = splitSentences(joined);
  const s = parts[(sentence || 1) - 1];
  return s ? s.trim() : null;
}

function placeOf(f) {
  if (f.line == null) return f.file + (f.heading === '設計書の全体' ? ' の設計書の全体' : ' の「' + f.heading + '」');
  const more = (f.otherLines || []).map(n => f.file + ' の ' + n + ' 行目').join('、');
  return f.file + ' の「' + f.heading + '」の ' + f.line + ' 行目' + (more ? '(同じ文: ' + more + ')' : '');
}

function build(jsonPath) {
  let data;
  try { data = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を JSON として読めない(' + (e.code || e.message) + ')'); }
  for (const k of ['stage', 'targets', 'upstreams', 'items', 'findings', 'checked']) if (!(k in data)) fail(jsonPath + ' が、キー「' + k + '」を持たない');
  const cache = {};
  const readDoc = file => {
    if (!(file in cache)) { try { cache[file] = fs.readFileSync(path.resolve(file), 'utf8'); } catch (e) { fail(file + ' を読めない(' + e.code + ')'); } }
    return cache[file];
  };
  data.items.forEach(it => { if (!MARKS.includes(it.mark)) fail('項目「' + it.name + '」の有無「' + it.mark + '」が、○、△、×、判定できない のどれでもない'); });
  data.findings.forEach((f, i) => {
    if (!CATEGORIES.includes(f.category)) fail('指摘 ' + (i + 1) + ' の分類「' + f.category + '」が、不足、曖昧、矛盾、推測依存 のどれでもない');
    if (f.line == null) { f.quote = NO_TEXT; } else {
      f.quote = extractQuote(readDoc(f.file), f.line, f.endLine, f.sentence);
      if (!f.quote) fail('指摘 ' + (i + 1) + ' の原文を、' + f.file + ' の ' + f.line + ' 行目から切り出せない');
    }
    f.place = placeOf(f);
  });
  return data;
}

function stamp(d) {
  const p = n => String(n).padStart(2, '0');
  return { name: d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()), text: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) };
}

const VIEWPOINTS = [['不足', '完全性'], ['不足', '条件の網羅性'], ['不足', 'データ定義'], ['不足', 'エラー仕様'], ['不足', '状態遷移'], ['不足', '処理順序'], ['不足', '追跡可能性'], ['曖昧', '一意性'], ['曖昧', '具体性'], ['曖昧', '条件と結果の対応'], ['曖昧', '境界値'], ['曖昧', '参照先'], ['曖昧', '用語統一'], ['矛盾', '整合性'], ['推測依存', '前提・制約'], ['推測依存', '知識依存性'], ['推測依存', '実装決定性'], ['推測依存', 'テスト決定性']];
const WEIGHT = ['矛盾', '不足', '曖昧', '推測依存'];
const TOP_N = 5;
const topOf = findings => findings.map((f, i) => i).sort((a, b) => (WEIGHT.indexOf(findings[a].category) - WEIGHT.indexOf(findings[b].category)) || a - b).slice(0, TOP_N);
const verdictOf = n => n ? '渡せない(指摘が ' + n + ' 件ある)' : '渡せる';
const MARK_CLASS = { '○': 'ok', '△': 'part', '×': 'no', '判定できない': 'na' };
const CAT_CLASS = { '不足': 'k1', '曖昧': 'k2', '矛盾': 'k3', '推測依存': 'k4' };

// 画面に出す文では、対象の設計書と上流の設計書と要件のフルパスを、ファイル名に置き換える。ファイル名が同じ 2 つ以上のファイルは、フルパスのままにする
function pathForms(p) {
  const abs = path.resolve(p);
  let real = abs;
  try { real = fs.realpathSync(abs); } catch (e) { real = abs; }
  return [p, abs, real, abs.replace(/^\/private(?=\/)/, ''), real.replace(/^\/private(?=\/)/, '')];
}

function shortPaths(text, paths) {
  const names = [...new Map(paths.map(p => [pathForms(p)[2], path.basename(p)])).values()];
  const unique = p => names.filter(n => n === path.basename(p)).length === 1;
  return [...new Set(paths.flatMap(pathForms))].filter(unique).sort((a, b) => b.length - a.length).reduce((s, p) => s.split(p).join(path.basename(p)), String(text == null ? '' : text));
}

// 表の行から切り出した原文は、表の区切りの「|」を区切りの記号として出し、「`」は出さない
function quoteHtml(q) {
  const t = String(q == null ? '' : q).replace(/`/g, '');
  if (!/^\|/.test(t)) return esc(t);
  return t.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => esc(c.trim())).join('<span class="sep">｜</span>');
}

const table = (head, rows, cls) => '<div class="wrap"><table class="' + cls + '"><thead><tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
const tr = cells => '<tr>' + cells.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>';

function renderPage(data, when) {
  const list = a => a.length ? a.join('、') : 'なし';
  const allPaths = data.targets.concat(data.upstreams);
  const disp = s => esc(shortPaths(s, allPaths)).replace(/([0-9０-９]+(?:[-〜～][0-9０-９]+)?\s*行目)/g, '<span class="nw">$1</span>');
  const cond = [['工程', data.stage], ['対象の設計書', list(data.targets)], ['上流の設計書と要件', list(data.upstreams)], ['点検した日時', when]];
  const counts = CATEGORIES.map(c => data.findings.filter(f => f.category === c).length);
  const sum = CATEGORIES.map((c, i) => '<tr><td>' + esc(c) + '</td><td class="n" data-c="' + esc(c) + '">' + counts[i] + '</td></tr>').concat('<tr class="total"><td>合計</td><td class="n" data-c="合計">' + data.findings.length + '</td></tr>');
  const items = data.items.map(it => '<tr><td>' + esc(it.name) + '</td><td><span class="mark ' + (MARK_CLASS[it.mark] || 'na') + '">' + esc(it.mark) + '</span></td><td>' + disp(it.missing || 'なし') + '</td><td class="sub">' + disp(it.places || 'なし') + '</td></tr>');
  const finds = data.findings.map((f, i) => '<tr class="f" tabindex="0" data-i="' + i + '" data-vp="' + esc(f.viewpoint) + '"><td class="sub">' + disp(f.place) + '</td><td class="q" data-i="' + i + '">' + quoteHtml(f.quote) + '</td><td class="c"><span class="cat ' + (CAT_CLASS[f.category] || '') + '">' + esc(f.category + '(' + f.viewpoint + ')') + '</span></td><td class="p" data-i="' + i + '">' + disp(f.problem) + '</td></tr>');
  if (!finds.length) finds.push('<tr><td colspan="4">AI が推測せずに実装とテストまで進められない箇所は、見つかりませんでした。</td></tr>');
  const notJudged = name => name === '追跡可能性' && !data.upstreams.length;
  const vps = VIEWPOINTS.map(([c, v]) => { const n = data.findings.filter(f => f.viewpoint === v).length; return '<button type="button" class="vp" data-vp="' + esc(v) + '" data-label="' + esc(c + '(' + v + ')') + '" data-count="' + (notJudged(v) ? '判定できない' : n + ' 件') + '"><span>' + esc(c + '(' + v + ')') + '</span><span class="cnt' + (n > 0 ? ' hit' : '') + '">' + (notJudged(v) ? '判定できない' : n + ' 件') + '</span></button>'; });
  const tops = topOf(data.findings).map((i, r) => { const f = data.findings[i]; return '<tr class="top" tabindex="0" data-i="' + i + '"><td class="r">' + (r + 1) + '</td><td class="sub">' + disp(f.place) + '</td><td><span class="cat ' + (CAT_CLASS[f.category] || '') + '">' + esc(f.category + '(' + f.viewpoint + ')') + '</span></td><td>' + disp(f.problem) + '</td></tr>'; });
  if (!tops.length) tops.push('<tr><td colspan="4">なし</td></tr>');
  const rest = Math.max(0, data.findings.length - TOP_N);
  const files = data.targets.map(t => '<tr><td>' + disp(t) + '</td><td class="n">' + data.findings.filter(f => f.file === t).length + '</td></tr>');
  const summary = '<p class="verdict" data-ok="' + (data.findings.length ? 'no' : 'yes') + '">このまま AI に渡せるか: <strong id="verdict">' + esc(verdictOf(data.findings.length)) + '</strong>' + (data.upstreams.length ? '' : '(上流の設計書と要件がないので、設計書の間の矛盾と追跡可能性は判定できない)') + '</p>'
    + '<h3>点検した設計書(' + data.targets.length + ' 本)</h3>' + table(['ファイル名', '指摘の件数'], files, 't-files')
    + '<h3>渡す前に決めること(重い順の上から ' + TOP_N + ' 件)</h3>' + table(['順位', '場所', '分類', 'AI が読むときの問題'], tops, 't-top click') + (rest ? '<p class="sub">ほかに ' + rest + ' 件あります。すべての指摘は「3. 指摘の一覧」にあります。</p>' : '') + '<h3>分類ごとの件数</h3>' + table(['分類', '件数'], sum, 't-sum');
  const views = [
    ['sum', '1. まとめ', summary],
    ['items', '2. 工程の項目の有無', table(['項目', '有無', '足りない要素', '書かれている箇所'], items, 't-items')],
    ['finds', '3. 指摘の一覧', table(['場所', '原文', '分類', 'AI が読むときの問題'], finds, 't-finds click')],
    ['cond', '4. 点検の条件', table(['項目', '値'], cond.map(tr), 't-cond')],
  ];
  const json = JSON.stringify({ stage: data.stage, targets: data.targets, upstreams: data.upstreams, checked: data.checked, items: data.items.map(it => ({ name: it.name, places: it.places || 'なし' })), total: data.findings.length, counts: Object.fromEntries(CATEGORIES.map((c, i) => [c, counts[i]])), findings: data.findings.map(f => ({ file: f.file, line: f.line == null ? null : f.line, endLine: f.endLine || null, sentence: f.sentence || 1, quote: f.quote, problem: f.problem, guess: f.guess, fix: f.fix, place: f.place, category: f.category, label: f.category + '(' + f.viewpoint + ')' })) }).replace(/</g, '\\u003c');
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n<title>AI への入力としての設計書の点検の結果</title>\n<style>' + STYLE + '</style><script>' + SO_JS + '</script></head><body>\n<div class="layout"><nav aria-label="画面">'
    + views.map(([id, t], i) => '<button type="button" class="scr" data-v="' + id + '"' + (i ? '' : ' aria-current="true"') + '>' + esc(t) + '</button>' + (id === 'finds' ? '<button type="button" class="vpt" aria-expanded="false" aria-controls="vps">観点で絞る(' + VIEWPOINTS.length + ')</button><div class="vps" id="vps">' + vps.join('') + '</div>' : '')).join('') + '</nav><main>'
    + views.map(([id, t, body], i) => '<section id="' + id + '"' + (i ? ' hidden' : '') + '><h2>' + esc(t) + '</h2>' + body + (id === 'finds' ? '<p class="empty" id="empty" hidden></p>' : '') + '</section>').join('')
    + '</main></div>\n<dialog id="dlg" aria-label="指摘の詳細"><div class="dh"><div><div class="sub" id="dlg-place"></div><div class="dl" id="dlg-label"></div></div><form method="dialog"><button class="close">閉じる</button></form></div><div class="blk"><div class="bt">AI が推測すること</div><div id="dlg-g"></div></div><div class="blk"><div class="bt fixc">直し方の案</div><div id="dlg-f"></div></div></dialog>\n'
    + '<script id="data" type="application/json">' + json + '</script>\n<script>' + CLIENT + '</script></body></html>\n';
}

// 幅 719px 以下では、表の 1 行を 1 枚のカードにし、セルの前に列の名前を出す。横に動かさずに、すべての列を読めるようにするため
const CARD_LABELS = { 't-files': ['ファイル名', '指摘の件数'], 't-top': ['順位', '場所', '分類', 'AI が読むときの問題'], 't-sum': ['分類', '件数'], 't-items': ['項目', '有無', '足りない要素', '書かれている箇所'], 't-finds': ['場所', '原文', '分類', 'AI が読むときの問題'], 't-cond': ['項目', '値'] };
const CARD_STYLE = '@media (max-width:719px){table,thead,tbody,tr,td{display:block;width:100%}.wrap{overflow:visible}thead{display:none}tr{background:var(--so-th);border-radius:var(--so-radius-md);margin:0 0 var(--so-space-md);padding:var(--so-space-sm) var(--so-space-md)}td{border:0;padding:var(--so-space-xs) 0;text-align:left!important}td::before{display:block;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub)}td[colspan]::before{content:none}'
  + Object.entries(CARD_LABELS).map(([c, labels]) => labels.map((l, i) => '.' + c + ' td:nth-child(' + (i + 1) + ')::before{content:"' + l + '"}').join('')).join('') + '}';

// 共通の見た目(skill-output.css の全文)を、<style> の先頭に入れる。外のファイルを読まない 1 ファイルの HTML にするため
const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8');
// 明るい表示と暗い表示の切り替えのボタン(skill-output-theme.js の全文)を、<head> の中の </style> のあとに入れる。外のファイルを読まない 1 ファイルの HTML にするため
const SO_JS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output-theme.js'), 'utf8');

// このスキルの CSS は、並び(幅、格子、表示の切り替え)だけとし、色、文字の大きさ、角、余白は var(--so-…) で書く
const STYLE = SO_CSS + '*{box-sizing:border-box}'
  + '.layout{display:grid;grid-template-columns:280px minmax(0,1fr);align-items:start;gap:var(--so-space-2xl);max-width:1360px;margin:0 auto;padding:var(--so-space-2xl)}'
  + 'nav{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-sm);display:flex;flex-direction:column;gap:var(--so-space-2xs);min-width:0}'
  + 'nav button{font:inherit;display:flex;align-items:center;justify-content:space-between;gap:var(--so-space-sm);width:100%;border:0;border-radius:var(--so-radius-sm);text-align:left;cursor:pointer;background:transparent;color:var(--so-fg)}'
  + 'button.scr{min-height:44px;padding:var(--so-space-sm) var(--so-space-md);font-size:var(--so-text-menu)}button.scr[aria-current]{background:var(--so-accent-soft);color:var(--so-accent)}'
  + '.vps{display:flex;flex-direction:column;gap:var(--so-space-2xs);margin:var(--so-space-2xs) 0 var(--so-space-xs) var(--so-space-md);padding-left:var(--so-space-sm);border-left:1px solid var(--so-line)}button.vpt{display:none}'
  + '@media (max-width:719px){button.vpt{display:flex;min-height:44px;margin:var(--so-space-2xs) 0 var(--so-space-2xs) var(--so-space-md);width:calc(100% - var(--so-space-md));padding:var(--so-space-sm);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);border:1px solid var(--so-line)}button.vpt::after{content:"開く";font-weight:var(--so-weight-body);color:var(--so-sub)}button.vpt[aria-expanded="true"]::after{content:"閉じる"}.vps{display:none}.vps.open{display:flex}}'
  + 'button.vp{min-height:44px;padding:var(--so-space-xs) var(--so-space-sm);font-size:var(--so-text-menu);color:var(--so-fg)}button.vp[aria-current]{background:var(--so-accent-soft);color:var(--so-accent)}button.vp span:first-child{min-width:0;overflow-wrap:anywhere}'
  + '.cnt{flex:none;padding:0 var(--so-space-sm);border-radius:var(--so-radius-full);font-size:var(--so-text-caption);background:var(--so-th);color:var(--so-sub)}.cnt.hit{background:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h3)}'
  + 'main{min-width:0;background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-2xl) var(--so-space-xl)}h2{margin:0 0 var(--so-space-lg);overflow-wrap:anywhere}'
  + '.wrap{overflow-x:auto}table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:var(--so-text-menu)}th{background:var(--so-th);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);text-align:left;padding:var(--so-space-sm) var(--so-space-md);border-top:1px solid var(--so-line);border-bottom:1px solid var(--so-line)}'
  + 'td{padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line-row);vertical-align:top;overflow-wrap:anywhere;word-break:break-word}td.sub,.sub{font-size:var(--so-text-caption);color:var(--so-sub)}'
  + '.t-cond th:first-child{width:220px}.t-sum,.t-files{max-width:560px}.t-files th:last-child,.t-files td.n{width:120px;text-align:right}.t-sum{max-width:560px}.t-sum th:last-child,.t-sum td.n{width:120px;text-align:right}.t-sum tr.total td{font-weight:var(--so-weight-h3);background:var(--so-th)}@media (max-width:719px){.t-sum td.n,.t-files td.n{width:100%}}'
  + '.t-items th:nth-child(1){width:140px}.t-items th:nth-child(2){width:120px}'
  + '.t-finds th:nth-child(1){width:190px}.t-finds th:nth-child(3){width:210px}.click tr.f,.click tr.top{cursor:pointer}.click tr.f:hover,.click tr.f:focus,.click tr.top:hover,.click tr.top:focus{background:var(--so-accent-soft);outline:none}'
  + '.verdict{margin:0 0 var(--so-space-xl);padding:var(--so-space-md) var(--so-space-lg);border-radius:var(--so-radius-md);background:var(--so-fix-bg);color:var(--so-fix)}.verdict[data-ok="yes"]{background:var(--so-ok-bg);color:var(--so-ok)}h3{margin:var(--so-space-xl) 0 var(--so-space-sm)}.t-top th:nth-child(1){width:64px}.t-top th:nth-child(2){width:190px}.t-top th:nth-child(3){width:210px}'
  + '.cat,.nw{white-space:nowrap}.sep{color:var(--so-sub);margin:0 var(--so-space-xs)}.empty{margin:var(--so-space-sm) 0 0;padding:var(--so-space-md) var(--so-space-lg);border-radius:var(--so-radius-md);background:var(--so-th);color:var(--so-sub)}'
  + '.mark,.cat{display:inline-block;padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3)}.mark.ok{background:var(--so-ok-bg);color:var(--so-ok)}.mark.part{background:var(--so-warn-bg);color:var(--so-warn)}.mark.no{background:var(--so-fix-bg);color:var(--so-fix)}.mark.na{background:var(--so-th);color:var(--so-sub)}'
  + '.cat{border-radius:var(--so-radius-full)}.k1{background:var(--so-warn-bg);color:var(--so-warn)}.k2{background:var(--so-accent-soft);color:var(--so-accent)}.k3{background:var(--so-fix-bg);color:var(--so-fix)}.k4{background:var(--so-ok-bg);color:var(--so-ok)}'
  + 'dialog{width:min(720px,calc(100vw - 32px));max-width:calc(100vw - 32px);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-2xl);background:var(--so-surface);color:var(--so-fg);overflow-wrap:anywhere}dialog::backdrop{background:color-mix(in srgb,var(--so-fg) 45%,transparent)}'
  + '.dh{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--so-space-lg)}.dh>div{min-width:0}.dl{font-size:var(--so-text-h3);font-weight:var(--so-weight-h3)}.close{font:inherit;font-size:var(--so-text-body);min-width:88px;min-height:44px;padding:0 var(--so-space-xl);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-th);color:var(--so-fg);cursor:pointer}'
  + '.blk{margin-top:var(--so-space-lg);padding-top:var(--so-space-md);border-top:1px solid var(--so-line)}.bt{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);margin-bottom:var(--so-space-xs)}.bt.fixc{color:var(--so-accent)}'
  + '@media (max-width:719px){.layout{grid-template-columns:minmax(0,1fr);padding:var(--so-space-lg)}main{padding:var(--so-space-lg)}}'
  + CARD_STYLE;

const CLIENT = "var D=JSON.parse(document.getElementById('data').textContent);var H=document.querySelector('#finds h2');var H0=H.textContent;"
  + "function show(id,vp){document.querySelectorAll('button.scr').forEach(function(b){if(b.dataset.v===id&&!vp)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});document.querySelectorAll('button.vp').forEach(function(b){if(vp&&b.dataset.vp===vp)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});document.querySelectorAll('main section').forEach(function(s){s.hidden=s.id!==id});document.querySelectorAll('tr.f').forEach(function(r){r.hidden=!!vp&&r.dataset.vp!==vp});var b=vp&&document.querySelector('button.vp[data-vp=\"'+vp+'\"]');H.textContent=b?H0+'('+b.dataset.label+' '+b.dataset.count+')':H0;var E=document.getElementById('empty'),W=document.querySelector('#finds .wrap'),n=document.querySelectorAll('tr.f:not([hidden])').length;E.hidden=!vp||n>0;W.hidden=!!vp&&n===0;E.textContent=b&&b.dataset.count==='判定できない'?'この観点は、上流の設計書と要件がないので、判定できません。':'この観点の指摘は 0 件です。'}"
  + "var T=document.querySelector('button.vpt'),V=document.getElementById('vps');T.addEventListener('click',function(){var o=!V.classList.contains('open');V.classList.toggle('open',o);T.setAttribute('aria-expanded',String(o))});"
  + "document.querySelectorAll('button.scr').forEach(function(b){b.addEventListener('click',function(){show(b.dataset.v,'')})});document.querySelectorAll('button.vp').forEach(function(b){b.addEventListener('click',function(){show('finds',b.dataset.vp)})});"
  + "function op(i){var f=D.findings[i];document.getElementById('dlg-place').textContent=f.place;document.getElementById('dlg-label').textContent=f.label;document.getElementById('dlg-g').textContent=f.guess;document.getElementById('dlg-f').textContent=f.fix;document.getElementById('dlg').showModal()}"
  + "document.querySelectorAll('tr.f,tr.top').forEach(function(r){r.addEventListener('click',function(){op(r.dataset.i)});r.addEventListener('keydown',function(e){if(e.key==='Enter')op(r.dataset.i)})});";

module.exports = { extractQuote, splitSentences, statementLines, parseLines, topOf, verdictOf, shortPaths, quoteHtml };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 2) { process.stderr.write('使い方: node render-html.js <点検の結果の JSON のパス> <出力先のフォルダ>\n'); process.exit(2); }
  const jsonPath = args[0];
  if (!/\.json$/.test(jsonPath)) fail(jsonPath + ' の名前が「.json」で終わらない');
  const data = build(jsonPath);
  const t = stamp(new Date());
  const out = path.join(args[1], 'AIへの入力の点検の結果-' + t.name + '.html');
  try { fs.writeFileSync(out, renderPage(data, t.text)); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
  process.stdout.write('書いた: ' + out + '(指摘 ' + data.findings.length + ' 件)\n');
}
