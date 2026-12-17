#!/usr/bin/env node
// 目的: テストケースの JSON(部分の JSON も可)の節「テストベースへの指摘」の、指摘の 1 件ごとの問題、直し方の案、影響が、4 つの条件(末尾が「。」、空欄なし、隣り合う同じ文なし、影響が部品を画面の上の位置で指さない)を満たすかを確かめる。
// 引数: <JSON のパス>
// 読むもの: 引数の JSON
// 書くもの: なし(結果を標準出力に出す)
// 終了コード: 0 は問題なし。1 は違反あり(標準出力に 1 行 1 件)。2 は呼び出しの誤りか、JSON を読めないか、形が違う
//
// 条件は、次の 4 つとする。
//   a. 末尾(末尾の空白を除く)が「。」で終わる。
//   b. 「<」と「>」で囲んだ空欄が残っていない。空欄は、「<」の直後が空白、数字、「/」でなく、中身が半角だけでなく、
//      中身に「 か 」を持たず、改行を含まない <…> とする(不等号、数字で始まる値の引用、決める項目を示す書き方、
//      <script> と </script> のような HTML のタグと、read-masked.mjs が伏せた字 <パスワードの字> は空欄としない。<SKILL.md があるフォルダ>、<TC-番号> は空欄とする)。
//   c. 「。」で区切り、空白を除いた隣り合う 2 文が同じでない(空の文は比べない)。
//   d. 影響が、「」で囲んだ引用のほかに、部品を画面の上の位置で指す語句(「1 つ目の入力欄」)を持たない。
// 指摘の名前は、部分の JSON の行の欄 key(「新-1」)か、最終の JSON の行の欄 番号(「指摘-1」)とする。
'use strict';
const fs = require('fs');

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(2); }

const args = process.argv.slice(2);
if (args.length !== 1) { process.stderr.write('使い方: node check-findings.js <JSON のパス>\n'); process.exit(2); }
const jsonPath = args[0];
let input;
try { input = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を JSON として読めない(' + (e.code || e.message) + ')'); }
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
if (!isObj(input)) fail(jsonPath + ' が JSON のオブジェクトでない');
if (input['節'] !== undefined && !isObj(input['節'])) fail(jsonPath + ' の 節 がオブジェクトでない');
const rows = (input['節'] || {})['テストベースへの指摘'] === undefined ? [] : input['節']['テストベースへの指摘'];
if (!Array.isArray(rows)) fail(jsonPath + ' の 節.テストベースへの指摘 が配列でない');

const FIELDS = [['問題', '問題'], ['直し方の案', '直し方の案'], ['影響', '影響']];
const findings = rows.map((f, i) => {
  const where = jsonPath + ' の 節.テストベースへの指摘 の ' + (i + 1) + ' 件目';
  if (!isObj(f)) fail(where + ' がオブジェクトでない');
  const key = typeof f.key === 'string' && f.key ? f.key : (Number.isInteger(f['番号']) ? '指摘-' + f['番号'] : null);
  if (!key) fail(where + ' が key か 番号 を持たない');
  for (const [k] of FIELDS) if (typeof f[k] !== 'string') fail(where + '(' + key + ')の ' + k + ' が文字でない');
  return { key, f };
});

const head = s => Array.from(s.trim()).slice(0, 40).join('');
// 「<」の直後が空白、数字、「/」のもの(不等号、「<8 文字以上>」のような値の引用、閉じタグ)と、
// 中身が半角だけのもの(<script> のような HTML のタグ)は、空欄としない。
const PLACEHOLDER = /<(?![\s0-9/])[^<>\n]*>/g;
const ASCII_TAG = /^<[A-Za-z][\x20-\x7e]*>$/;
// 部品を画面の上の位置で指す語句(check-stage-boundary.js の POS と同じ形)と、「」で囲んだ引用
const POS = /(?:[0-9０-９]+|[一二三四五六七八九十]+)\s*(?:つ目|番目)の[^\s。、()]{0,20}?(?:欄|ボタン|項目|リンク|選択肢|チェックボックス)/g;
const QUOTE = /「[^「」]*」/g;
const problems = [];

for (const { key, f } of findings) {
  for (const [k, label] of FIELDS) {
    const text = f[k];
    const add = (cond, sentence) => problems.push(key + ' の ' + label + ': ' + cond + ': 「' + head(sentence) + '」');
    const pieces = text.split('。');
    // a. 末尾が「。」で終わる
    if (!text.trimEnd().endsWith('。')) add('末尾が「。」で終わらない', pieces.filter(p => p.trim()).pop() || text);
    // b. 空欄が残っていない
    for (const m of text.matchAll(PLACEHOLDER)) {
      if (m[0] === '<パスワードの字>' || m[0].includes(' か ') || ASCII_TAG.test(m[0])) continue;
      const start = text.lastIndexOf('。', m.index - 1) + 1;
      const end = text.indexOf('。', m.index + m[0].length);
      add('空欄 ' + m[0] + ' が残っている', text.slice(start, end < 0 ? undefined : end));
    }
    // c. 隣り合う 2 文が同じでない
    const sentences = pieces.map(p => p.replace(/\s/g, '')).filter(Boolean);
    for (let j = 1; j < sentences.length; j++) {
      if (sentences[j] === sentences[j - 1]) add('隣り合う 2 文が同じ', sentences[j]);
    }
    // d. 影響が、部品を画面の上の位置で指さない(「」の中のテストベースの引用は見ない)
    if (k === '影響') for (const x of new Set(text.replace(QUOTE, '').match(POS) || [])) add('部品を画面の上の位置「' + x + '」で指す', pieces.find(p => p.replace(QUOTE, '').includes(x)) || text);
  }
}

if (problems.length) {
  for (const p of problems) process.stdout.write('違反: ' + p + '\n');
  process.exit(1);
}
process.stdout.write('問題なし: 指摘 ' + findings.length + ' 件の問題、直し方の案、影響が、4 つの条件を満たす\n');
