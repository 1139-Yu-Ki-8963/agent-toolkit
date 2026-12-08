#!/usr/bin/env node
// 実行者が文の欄を書いたレポートの中身の JSON を、レポートの下書き draft.json と照らし合わせ、数で決まる欄の違いと、文の決まりに合わない文を挙げる。
// 使い方: node check-report.js <レポートの下書きの JSON のパス> <レポートの中身の JSON のパス>
// 終了コード: 0 は正常(標準出力に「合っている:」で始まる 1 行)、1 は指摘あり(標準出力に「指摘:」で始まる行を 1 件 1 行)、2 は呼び出しの誤り(標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');

const TEXTS = { fixes: ['title', 'expected', 'actual', 'frameLabel', 'fix', 'where'], decisions: ['title', 'expected', 'actual', 'candidates', 'recommend'] };
const FREE = ['fix', 'where'];
const UNSURE = ['確かめていない', '未確認'];
const OLD = ['最悪', '見本'];
const INNER = ['入れ物', '箱', '帯', '要素', 'サロゲートペア', '禁則', 'null'];
const CONDITION_WORDS = ['ふだんの幅', '320px', '狭い画面', '広い画面', '最大の幅', '拡大', '暗い配色'];
const NAMES = { title: '題', expected: '本来の表示', actual: '実際の表示', frameLabel: '赤い枠が囲んでいる所', fix: '直し方', where: '直す場所', candidates: '候補', recommend: '勧めと理由' };
const USAGE = '使い方: node check-report.js <レポートの下書きの JSON のパス> <レポートの中身の JSON のパス>\n';

function blank(d) {
  const c = JSON.parse(JSON.stringify(d));
  for (const part of Object.keys(TEXTS)) for (const x of c[part] || []) for (const k of TEXTS[part]) x[k] = '';
  return c;
}

function diff(a, b, at, out) {
  if (a === b) return;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], at ? at + '.' + k : k, out);
    return;
  }
  out.push(at);
}

function review(draft, report) {
  const problems = [];
  const changed = [];
  diff(blank(draft), blank(report), '', changed);
  for (const at of changed) problems.push('数で決まる欄が下書きと違う(' + at + ')');
  const nos = { 直すところ: new Set((draft.fixes || []).map(x => x.no)), 決めてほしいこと: new Set((draft.decisions || []).map(x => x.no)) };
  for (const part of Object.keys(TEXTS)) {
    for (const x of report[part] || []) {
      const head = (part === 'fixes' ? '直すところ ' : '決めてほしいこと ') + x.no + ' の';
      for (const k of TEXTS[part]) {
        const v = x[k];
        if (typeof v !== 'string' || v.trim() === '') { problems.push(head + NAMES[k] + 'が空'); continue; }
        for (const w of UNSURE) if (v.includes(w)) problems.push(head + NAMES[k] + 'が「' + w + '」を持つ');
        for (const w of OLD) if (v.includes(w)) problems.push(head + NAMES[k] + 'が「' + w + '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)');
        if (!FREE.includes(k)) for (const w of INNER) if (v.replace(/「[^」]*」/g, '').includes(w)) problems.push(head + NAMES[k] + 'が、直し方と直す場所のほかに書かない語「' + w + '」を持つ');
        for (const m of v.matchAll(/(直すところ|決めてほしいこと) ?(\d+)/g)) if (!nos[m[1]].has(Number(m[2]))) problems.push(head + NAMES[k] + 'が、ない「' + m[1] + ' ' + m[2] + '」を指す');
      }
      if (typeof x.title === 'string') {
        if ([...x.title].length > 40) problems.push(head + '題が 40 字を超える(' + [...x.title].length + ' 字)');
        for (const w of CONDITION_WORDS) if (x.title.includes(w)) problems.push(head + '題が条件の語「' + w + '」を持つ');
      }
    }
  }
  return problems;
}

function main(argv) {
  if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
  let draft, report;
  try {
    draft = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    report = JSON.parse(fs.readFileSync(argv[1], 'utf8'));
    if (!Array.isArray(draft.fixes) || !Array.isArray(draft.decisions)) throw new Error('下書きが fixes と decisions の配列を持たない');
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
  const problems = review(draft, report);
  if (problems.length) { process.stdout.write(problems.map(p => '指摘: ' + p + '\n').join('')); return 1; }
  process.stdout.write('合っている: 直すところ ' + report.fixes.length + ' 件、決めてほしいこと ' + report.decisions.length + ' 件\n');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { TEXTS, review };
