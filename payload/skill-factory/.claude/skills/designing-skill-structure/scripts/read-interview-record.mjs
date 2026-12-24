#!/usr/bin/env node
// 目的: 聞き取りの記録を読み、見出しの名前が「調査の結果」「調べた範囲」の 2 つの章があるかを確かめ、全文と 2 つの章の本文を JSON で出す
// 引数: "<聞き取りの記録のパス>"
// 読むもの: <聞き取りの記録のパス>
// 書くもの: なし(標準出力に、欄「全文」「調査の結果」「調べた範囲」を持つ JSON を出す)
// 終了コード: 0 は 2 つの章がある。1 は読めないか、章がない。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length > 0) stop(2, 'read-interview-record.mjs の引数が、聞き取りの記録のパスの 1 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');
let text;
try {
  text = fs.readFileSync(file, 'utf8');
} catch {
  stop(1, `${file} を読めない。`, 'defining-skill-requirements が要件定義書と同じフォルダに書いた聞き取りの記録があるかを確かめ、なければ、defining-skill-requirements で作り直してから、もう一度実行する。');
}
// 改行の書き方(LF と CRLF)が違う記録でも、見出しの行を同じ文字として比べられるようにする
const lines = text.split(/\r?\n/);
const body = (name) => {
  const at = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  return lines.slice(at + 1, end < 0 ? lines.length : end).join('\n').trim();
};
const NAMES = ['調査の結果', '調べた範囲'];
const missing = NAMES.filter((n) => body(n) === null);
if (missing.length > 0) stop(1, `${file} に章 ${missing.join('、')} がない。`, 'defining-skill-requirements で聞き取りの記録を作り直してから、もう一度実行する。');
console.log(JSON.stringify({ 全文: text, 調査の結果: body('調査の結果'), 調べた範囲: body('調べた範囲') }, null, 2));
