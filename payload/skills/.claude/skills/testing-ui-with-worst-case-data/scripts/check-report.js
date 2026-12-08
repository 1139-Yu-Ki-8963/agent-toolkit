#!/usr/bin/env node
// 実行者が文の欄だけを書いた texts.json を、レポートの下書き draft.json と照らし合わせ、番号と欄の名前の違いと、文の決まりに合わない文を挙げる。指摘がないときは、draft.json と texts.json からレポートの中身 report.json を、draft.json と同じフォルダに書く。
// 使い方: node check-report.js <レポートの下書きの JSON のパス> <文の欄の JSON のパス>
// texts.json の形: { "fixes": [{ "no": 1, "title", "expected", "actual", "frameLabel", "fix", "where" }], "decisions": [{ "no": 1, "title", "expected", "actual", "candidates", "recommend" }] }。決めてほしいことの actual は、下書きの actual が空でないとき下書きのものを使い、texts.json の actual は読まない。
// draft.json と同じフォルダに photos.json があり、その fixes.<番号>.frames が 0 の直すところは、frameLabel を空でよいとする(photo.frames が空でないのに写真で枠が描けなかったとき)。photos.json がないときは、photo.frames が空の直すところだけが空でよい。
// 終了コード: 0 は正常(標準出力に「合っている:」で始まる 1 行。report.json を書く)、1 は指摘あり(標準出力に「指摘:」で始まる行を 1 件 1 行。report.json を書かない)、2 は呼び出しの誤り(標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const path = require('path');

const TEXTS = { fixes: ['title', 'expected', 'actual', 'frameLabel', 'fix', 'where'], decisions: ['title', 'expected', 'actual', 'candidates', 'recommend'] };
const FREE = ['fix', 'where'];
const UNSURE = ['確かめていない', '未確認'];
const OLD = ['最悪', '見本'];
const INNER = ['入れ物', '箱', '帯', '要素', 'サロゲートペア', '禁則', 'null'];
const CONDITION_WORDS = ['ふだんの幅', '320px', '狭い画面', '広い画面', '最大の幅', '拡大', '暗い配色'];
const NAMES = { title: '題', expected: '本来の表示', actual: '実際の表示', frameLabel: '赤い枠が囲んでいる所', fix: '直し方', where: '直す場所', candidates: '候補', recommend: '勧めと理由' };
const USAGE = '使い方: node check-report.js <レポートの下書きの JSON のパス> <文の欄の JSON のパス>\n';
const noFrame = x => Array.isArray(x.photo && x.photo.frames) && x.photo.frames.length === 0;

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

function review(draft, report, photos) {
  const notDrawn = x => !!(photos && photos.fixes && photos.fixes[x.no] && photos.fixes[x.no].frames === 0);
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
        if (typeof v !== 'string' || v.trim() === '') {
          if (!(part === 'fixes' && k === 'frameLabel' && (noFrame(x) || notDrawn(x)))) problems.push(head + NAMES[k] + 'が空');
          continue;
        }
        for (const w of UNSURE) if (v.includes(w)) problems.push(head + NAMES[k] + 'が「' + w + '」を持つ');
        if (k !== 'where') for (const w of OLD) if (v.includes(w)) problems.push(head + NAMES[k] + 'が「' + w + '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)');
        if (!FREE.includes(k)) for (const w of INNER) if (v.replace(/「[^」]*」/g, '').includes(w)) problems.push(head + NAMES[k] + 'が、直し方と直す場所のほかに書かない語「' + w + '」を持つ');
        for (const m of v.matchAll(/(直すところ|決めてほしいこと)( ?)(\d+)/g)) {
          if (m[2] === '') problems.push(head + NAMES[k] + 'が、空白のない「' + m[0] + '」を持つ(「' + m[1] + ' ' + m[3] + '」と書く)');
          else if (!nos[m[1]].has(Number(m[3]))) problems.push(head + NAMES[k] + 'が、ない「' + m[1] + ' ' + m[3] + '」を指す');
        }
      }
      if (part === 'decisions') {
        const rec = typeof x.recommend === 'string' ? x.recommend : '', can = typeof x.candidates === 'string' ? x.candidates : '';
        if (rec.trim() !== '' && !rec.includes('。')) problems.push(head + NAMES.recommend + 'が「。」を持たない(勧めを 1 文で言い切り、続けて理由を書く)');
        const first = rec.split('。')[0].trim();
        if (can.trim() !== '' && !can.includes('、') && can.trim().replace(/。$/, '') !== first) problems.push(head + NAMES.candidates + 'が読点「、」を持たない(候補を読点で並べる)');
      }
      if (typeof x.title === 'string') {
        if ([...x.title].length > 40) problems.push(head + '題が 40 字を超える(' + [...x.title].length + ' 字)');
        for (const w of CONDITION_WORDS) if (x.title.includes(w)) problems.push(head + '題が条件の語「' + w + '」を持つ');
      }
    }
  }
  return problems;
}

// texts.json の番号と欄の名前を下書きと照らし合わせ、下書きに文の欄を入れたレポートの中身を作る。
function build(draft, texts) {
  const problems = [];
  const report = JSON.parse(JSON.stringify(draft));
  for (const part of Object.keys(TEXTS)) {
    const label = part === 'fixes' ? '直すところ' : '決めてほしいこと';
    const given = new Map();
    const list = texts && texts[part];
    if (list !== undefined && !Array.isArray(list)) problems.push('文の欄の ' + part + ' が配列でない');
    for (const t of Array.isArray(list) ? list : []) {
      if (!t || typeof t !== 'object' || !Number.isInteger(t.no)) { problems.push(label + ' の文の欄に、番号 no がない項目がある'); continue; }
      if (!report[part].some(x => x.no === t.no)) { problems.push(label + ' ' + t.no + ' は、下書きにない番号'); continue; }
      if (given.has(t.no)) problems.push(label + ' ' + t.no + ' が 2 回ある');
      given.set(t.no, t);
      for (const k of Object.keys(t)) if (k !== 'no' && !TEXTS[part].includes(k)) problems.push(label + ' ' + t.no + ' の「' + k + '」は、文の欄の名前でない');
    }
    for (const x of report[part]) {
      const t = given.get(x.no);
      if (!t) { problems.push(label + ' ' + x.no + ' の文の欄が、texts.json にない'); continue; }
      const own = part === 'decisions' && typeof x.actual === 'string' && x.actual.trim() !== '';
      for (const k of TEXTS[part]) if (!(own && k === 'actual')) x[k] = t[k];
    }
  }
  return { problems, report };
}

function main(argv) {
  if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
  let draft, texts;
  try {
    draft = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    texts = JSON.parse(fs.readFileSync(argv[1], 'utf8'));
    if (!Array.isArray(draft.fixes) || !Array.isArray(draft.decisions)) throw new Error('下書きが fixes と decisions の配列を持たない');
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
  let photos;
  try { photos = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(argv[0])), 'photos.json'), 'utf8')); } catch (e) { photos = undefined; }
  const built = build(draft, texts);
  const problems = built.problems.concat(review(draft, built.report, photos));
  if (problems.length) { process.stdout.write(problems.map(p => '指摘: ' + p + '\n').join('')); return 1; }
  const out = path.join(path.dirname(path.resolve(argv[0])), 'report.json');
  try { fs.writeFileSync(out, JSON.stringify(built.report, null, 2) + '\n'); } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
  process.stdout.write('合っている: 直すところ ' + built.report.fixes.length + ' 件、決めてほしいこと ' + built.report.decisions.length + ' 件(書いた: ' + out.split(path.sep).join('/') + ')\n');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { TEXTS, review, build };
