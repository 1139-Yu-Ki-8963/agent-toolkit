#!/usr/bin/env node
// 点検の結果の JSON 1 本から、出力先のフォルダに、4 つの画面を持つ 1 ファイルの HTML を書く。原文は、元の設計書から切り出す。
// 使い方: node render-html.js <点検の結果の JSON のパス> <出力先のフォルダ>
// 終了コード: 0 は正常(書けた)、2 は呼び出しの誤り(引数の数の誤りと、渡した JSON か設計書を読めないか形が違うか HTML を書けないこと。標準エラーに「失敗:」か「使い方:」)。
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
  const more = (f.otherLines || []).map(n => n + ' 行目').join('、');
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

const table = (head, rows, cls) => '<div class="wrap"><table' + (cls ? ' class="' + cls + '"' : '') + '><thead><tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
const tr = cells => '<tr>' + cells.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>';

function renderPage(data, when) {
  const list = a => a.length ? a.join('、') : 'なし';
  const cond = [['工程', data.stage], ['対象の設計書', list(data.targets)], ['上流の設計書と要件', list(data.upstreams)], ['点検した日時', when]];
  if (!data.upstreams.length) cond.push(['判定できない観点', '矛盾(設計書の間)、追跡可能性(上流の設計書と要件がないため)']);
  const counts = CATEGORIES.map(c => data.findings.filter(f => f.category === c).length);
  const sum = CATEGORIES.map((c, i) => '<tr><td>' + esc(c) + '</td><td class="n" data-c="' + esc(c) + '">' + counts[i] + '</td></tr>').concat('<tr><td>合計</td><td class="n" data-c="合計">' + data.findings.length + '</td></tr>');
  const items = data.items.map(it => tr([it.name, it.mark, it.missing || 'なし', it.places || 'なし']));
  const finds = data.findings.map((f, i) => '<tr class="f" tabindex="0" data-i="' + i + '"><td>' + esc(f.place) + '</td><td class="q" data-i="' + i + '">' + esc(f.quote) + '</td><td class="c">' + esc(f.category + '(' + f.viewpoint + ')') + '</td><td class="p" data-i="' + i + '">' + esc(f.problem) + '</td></tr>');
  if (!finds.length) finds.push('<tr><td colspan="4">AI が推測せずに実装とテストまで進められない箇所は、見つかりませんでした。</td></tr>');
  const views = [
    ['cond', '1. 点検の条件', table(['項目', '値'], cond.map(tr))],
    ['sum', '2. まとめ', table(['分類', '件数'], sum)],
    ['items', '3. 工程の項目の有無', table(['項目', '有無', '足りない要素', '書かれている箇所'], items)],
    ['finds', '4. 指摘の一覧', table(['場所', '原文', '分類', 'AI が読むときの問題'], finds, 'click')],
  ];
  const json = JSON.stringify({ stage: data.stage, targets: data.targets, checked: data.checked, total: data.findings.length, counts: Object.fromEntries(CATEGORIES.map((c, i) => [c, counts[i]])), findings: data.findings.map(f => ({ file: f.file, line: f.line == null ? null : f.line, endLine: f.endLine || null, sentence: f.sentence || 1, quote: f.quote, problem: f.problem, guess: f.guess, fix: f.fix, place: f.place })) }).replace(/</g, '\\u003c');
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n<title>AI への入力としての設計書の点検の結果</title>\n<style>' + STYLE + '</style></head><body>\n<div class="page"><nav aria-label="画面">'
    + views.map(([id, t], i) => '<button type="button" data-v="' + id + '"' + (i ? '' : ' aria-current="true"') + '>' + esc(t) + '</button>').join('') + '</nav><main>'
    + views.map(([id, t, body], i) => '<section id="' + id + '"' + (i ? ' hidden' : '') + '><h2>' + esc(t) + '</h2>' + body + '</section>').join('')
    + '</main></div>\n<dialog id="dlg"><h3 id="dlg-t"></h3><dl><dt>原文</dt><dd id="dlg-q"></dd><dt>AI が読むときの問題</dt><dd id="dlg-p"></dd><dt>AI が推測すること</dt><dd id="dlg-g"></dd><dt>直し方の案</dt><dd id="dlg-f"></dd></dl><form method="dialog"><button>閉じる</button></form></dialog>\n'
    + '<script id="data" type="application/json">' + json + '</script>\n<script>' + CLIENT + '</script></body></html>\n';
}

const STYLE = ':root{--bg:#f5f6f8;--card:#fff;--fg:#1c2430;--muted:#566273;--line:#d9dee6;--head:#eef1f5;--accent:#2f5d8a}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 system-ui,sans-serif}'
  + '.page{display:flex;gap:16px;max-width:1280px;margin:0 auto;padding:16px}nav{flex:0 0 200px;display:flex;flex-direction:column;gap:4px}nav button{text-align:left;padding:8px 10px;border:1px solid var(--line);background:var(--card);border-radius:6px;font:inherit;cursor:pointer}nav button[aria-current]{background:var(--accent);color:#fff;border-color:var(--accent)}'
  + 'main{flex:1 1 auto;min-width:0}h2{margin:0 0 12px;font-size:18px}.wrap{max-width:100%}table{width:100%;table-layout:fixed;border-collapse:collapse;background:var(--card)}th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere;word-break:break-word}th{background:var(--head)}td.n{text-align:right}'
  + 'table.click tbody tr.f{cursor:pointer}table.click tbody tr.f:hover,table.click tbody tr.f:focus{background:#e3ecf6;outline:none}dialog{width:min(640px,calc(100vw - 32px));max-width:calc(100vw - 32px);border:1px solid var(--line);border-radius:8px;overflow-wrap:anywhere}dialog dt{font-weight:bold;margin-top:8px}dialog dd{margin:0}'
  + '@media (max-width:720px){.page{flex-direction:column;padding:12px}nav{flex:none;flex-direction:row;flex-wrap:wrap}nav button{flex:1 1 45%}th,td{padding:4px 5px;font-size:13px}}';

const CLIENT = "var D=JSON.parse(document.getElementById('data').textContent);document.querySelectorAll('nav button').forEach(function(b){b.addEventListener('click',function(){document.querySelectorAll('nav button').forEach(function(x){x.removeAttribute('aria-current')});b.setAttribute('aria-current','true');document.querySelectorAll('main section').forEach(function(s){s.hidden=s.id!==b.dataset.v})})});"
  + "function op(i){var f=D.findings[i];document.getElementById('dlg-t').textContent='指摘 '+(+i+1)+': '+f.place;document.getElementById('dlg-q').textContent=f.quote;document.getElementById('dlg-p').textContent=f.problem;document.getElementById('dlg-g').textContent=f.guess;document.getElementById('dlg-f').textContent=f.fix;document.getElementById('dlg').showModal()}"
  + "document.querySelectorAll('tr.f').forEach(function(r){r.addEventListener('click',function(){op(r.dataset.i)});r.addEventListener('keydown',function(e){if(e.key==='Enter')op(r.dataset.i)})});";

module.exports = { extractQuote, splitSentences, statementLines, parseLines };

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
