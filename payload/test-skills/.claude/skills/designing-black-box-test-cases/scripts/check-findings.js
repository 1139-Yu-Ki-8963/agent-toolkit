#!/usr/bin/env node
// 指摘の材料の JSON(references/テストケースの作り方.md の章「テストベースへの指摘の作り方」の形)の、
// 指摘の 1 件ごとの problem(問題)、fix(直し方の案)、impact(影響)が、次の 3 つの条件を満たすかを確かめる。
//   a. 末尾(末尾の空白を除く)が「。」で終わる。
//   b. 「<」と「>」で囲んだ空欄が残っていない。空欄は、「<」の直後が空白、数字、「/」でなく、中身が半角だけでなく、
//      中身に「 か 」を持たず、改行を含まない <…> とする(不等号、数字で始まる値の引用、決める項目を示す書き方、
//      <script> と </script> のような HTML のタグは空欄としない。<SKILL.md があるフォルダ>、<TC-番号> は空欄とする)。
//   c. 「。」で区切り、空白を除いた隣り合う 2 文が同じでない(空の文は比べない)。
// 使い方: node check-findings.js <指摘の材料の JSON のパス>
// 終了コード: 0 は問題なし(標準出力に「問題なし:」で始まる 1 行)。1 は違反あり(標準出力に 1 行 1 件)。
//             2 は呼び出しの誤りか、JSON を読めないか、形が違う(標準エラーに「失敗:」で始まる理由)。
'use strict';
const fs = require('fs');

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(2); }

const args = process.argv.slice(2);
if (args.length !== 1) { process.stderr.write('使い方: node check-findings.js <指摘の材料の JSON のパス>\n'); process.exit(2); }
const jsonPath = args[0];
let input;
try { input = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を JSON として読めない(' + (e.code || e.message) + ')'); }
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
if (!isObj(input)) fail(jsonPath + ' が JSON のオブジェクトでない');
if (!Array.isArray(input.findings)) fail(jsonPath + ' の findings が配列でない');

const FIELDS = [['problem', '問題'], ['fix', '直し方の案'], ['impact', '影響']];
input.findings.forEach((f, i) => {
  const where = jsonPath + ' の findings の ' + (i + 1) + ' 件目';
  if (!isObj(f)) fail(where + ' がオブジェクトでない');
  if (typeof f.key !== 'string' || !f.key) fail(where + ' が key を持たない');
  for (const [k] of FIELDS) if (typeof f[k] !== 'string') fail(where + '(' + f.key + ')の ' + k + ' が文字でない');
});

const head = s => Array.from(s.trim()).slice(0, 40).join('');
// 「<」の直後が空白、数字、「/」のもの(不等号、「<8 文字以上>」のような値の引用、閉じタグ)と、
// 中身が半角だけのもの(<script> のような HTML のタグ)は、空欄としない。
const PLACEHOLDER = /<(?![\s0-9/])[^<>\n]*>/g;
const ASCII_TAG = /^<[A-Za-z][\x20-\x7e]*>$/;
const problems = [];

for (const f of input.findings) {
  for (const [k, label] of FIELDS) {
    const text = f[k];
    const add = (cond, sentence) => problems.push(f.key + ' の ' + label + ': ' + cond + ': 「' + head(sentence) + '」');
    const pieces = text.split('。');
    // a. 末尾が「。」で終わる
    if (!text.trimEnd().endsWith('。')) add('末尾が「。」で終わらない', pieces.filter(p => p.trim()).pop() || text);
    // b. 空欄が残っていない
    for (const m of text.matchAll(PLACEHOLDER)) {
      if (m[0].includes(' か ') || ASCII_TAG.test(m[0])) continue;
      const start = text.lastIndexOf('。', m.index - 1) + 1;
      const end = text.indexOf('。', m.index + m[0].length);
      add('空欄 ' + m[0] + ' が残っている', text.slice(start, end < 0 ? undefined : end));
    }
    // c. 隣り合う 2 文が同じでない
    const sentences = pieces.map(p => p.replace(/\s/g, '')).filter(Boolean);
    for (let j = 1; j < sentences.length; j++) {
      if (sentences[j] === sentences[j - 1]) add('隣り合う 2 文が同じ', sentences[j]);
    }
  }
}

if (problems.length) {
  for (const p of problems) process.stdout.write('違反: ' + p + '\n');
  process.exit(1);
}
process.stdout.write('問題なし: 指摘 ' + input.findings.length + ' 件の問題、直し方の案、影響が、3 つの条件を満たす\n');
