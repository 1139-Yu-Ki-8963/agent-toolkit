#!/usr/bin/env node
// render-html.js が書いた HTML 1 本を確かめる。原文が元の設計書と一致する、件数が合う、点検した行が対象の設計書のファイルごとに記載の行のすべてを持つ、AI が読むときの問題が 2 文の形で空でない、外の URL を読まない、の 5 つを見る。
// 使い方: node check-html.js <点検の結果の HTML のパス>
// 終了コード: 0 は正常(標準出力に「問題なし:」)、1 は指摘あり(標準出力に「問題:」の行)、2 は呼び出しの誤り(HTML を読めないことを含む)。
'use strict';
const fs = require('fs');
const path = require('path');
const { extractQuote, splitSentences, statementLines, parseLines } = require('./render-html.js');

const CATEGORIES = ['不足', '曖昧', '矛盾', '推測依存'];
const NO_TEXT = 'なし(書かれていない)';
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function check(html) {
  const problems = [];
  const m = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) return ['HTML が、点検の結果のデータ(script id="data")を持たない'];
  const data = JSON.parse(m[1]);
  const cells = cls => Object.fromEntries([...html.matchAll(new RegExp('<td class="' + cls + '" data-i="(\\d+)">([\\s\\S]*?)</td>', 'g'))].map(x => [x[1], unesc(x[2])]));
  const quotes = cells('q');
  const texts = cells('p');
  const docs = {};
  data.findings.forEach((f, i) => {
    const n = '指摘 ' + (i + 1);
    let want = NO_TEXT;
    if (f.line != null) {
      if (!(f.file in docs)) { try { docs[f.file] = fs.readFileSync(path.resolve(f.file), 'utf8'); } catch (e) { docs[f.file] = null; } }
      want = docs[f.file] == null ? null : extractQuote(docs[f.file], f.line, f.endLine, f.sentence);
      if (want == null) problems.push(n + ': ' + f.file + ' の ' + f.line + ' 行目を読めない');
    }
    if (want != null && quotes[i] !== want) problems.push(n + ': 原文が、元のファイルの文と一致しない(HTML「' + quotes[i] + '」、元「' + want + '」)');
    const p = (texts[i] || '').trim();
    const sentences = splitSentences(p).filter(x => /。$/.test(x));
    if (!p) problems.push(n + ': AI が読むときの問題が空');
    else if (sentences.length !== 2 || !/^そのため、/.test(sentences[1]) || !/が ?1 ?通りに決まらない。$/.test(sentences[1])) problems.push(n + ': AI が読むときの問題が、2 文目を「そのため、〜が 1 通りに決まらない。」とした 2 文でない');
  });
  (data.targets || []).forEach(file => {
    const entry = (data.checked || []).find(c => c.file === file);
    const got = entry ? parseLines(entry.lines) : null;
    if (!entry || !got) { problems.push(file + ': 点検した行の番号の記録がないか、形が「3-5,8」の形でない'); return; }
    let text;
    try { text = fs.readFileSync(path.resolve(file), 'utf8'); } catch (e) { problems.push(file + ' を読めない'); return; }
    const want = statementLines(text);
    if (entry.count !== want.size) problems.push(file + ': 点検した記載の件数が ' + entry.count + ' 件で、元のファイルの記載の行の ' + want.size + ' 件と合わない');
    const missing = [...want].filter(n => !got.has(n));
    if (missing.length) problems.push(file + ': 記載の行 ' + want.size + ' 行のうち、点検していない行が ' + missing.length + ' 行ある(' + missing.slice(0, 20).join('、') + (missing.length > 20 ? '、…' : '') + ')');
  });
  const rows = (html.match(/<tr class="f" /g) || []).length;
  if (rows !== data.findings.length) problems.push('指摘の一覧の行が ' + rows + ' 行で、指摘の ' + data.findings.length + ' 件と合わない');
  const n = c => { const x = html.match(new RegExp('<td class="n" data-c="' + c + '">(\\d+)</td>')); return x ? +x[1] : null; };
  const byCat = CATEGORIES.map(c => n(c));
  const actual = CATEGORIES.map(c => (html.match(new RegExp('<td class="c"><span class="cat [^"]*">' + c + '\\(', 'g')) || []).length);
  CATEGORIES.forEach((c, i) => { if (byCat[i] !== actual[i]) problems.push('まとめの「' + c + '」が ' + byCat[i] + ' 件で、指摘の一覧の ' + actual[i] + ' 件と合わない'); });
  if (n('合計') !== rows || byCat.reduce((a, b) => a + (b || 0), 0) !== rows) problems.push('まとめの合計が ' + n('合計') + ' 件で、指摘の一覧の ' + rows + ' 行と合わない');
  if (/<(?:script|img|iframe|link)[^>]+(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i.test(html) || /@import|url\(\s*["']?(?:https?:)?\/\//i.test(html) || /<link\b/i.test(html)) problems.push('HTML が、外のファイルか URL を読む');
  return problems;
}

module.exports = { check };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1) { process.stderr.write('使い方: node check-html.js <点検の結果の HTML のパス>\n'); process.exit(2); }
  let html;
  try { html = fs.readFileSync(args[0], 'utf8'); } catch (e) { process.stderr.write('失敗: ' + args[0] + ' を読めない(' + e.code + ')\n'); process.exit(2); }
  const problems = check(html);
  if (problems.length) { problems.forEach(p => process.stdout.write('問題: ' + p + '\n')); process.exit(1); }
  process.stdout.write('問題なし: ' + args[0] + '\n');
}
