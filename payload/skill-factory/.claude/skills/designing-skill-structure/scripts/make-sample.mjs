#!/usr/bin/env node
// 目的: リファレンスの章「分割設計書の雛形」と章「スキルの間の受け渡しの決め方」が持つ、架空の要件定義書「議事録の整理」の出力の例を写し、最終出力の見本(分割設計書とテストの見本の議事録)を書く。日時と乱数を持たないので、流すたびに同じ中身になる。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトの 1 つ上の references/分割設計書の雛形と判定の基準.md
// 書くもの: <見本のフォルダ>/分割設計書.md、<見本のフォルダ>/テストの見本/議事録.md
// 終了コード: 0 は見本を書いた。2 は引数の誤りか、リファレンスに出力の例がない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '分割設計書の雛形と判定の基準.md');
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}

// 改行の書き方(LF と CRLF)が違うリファレンスでも、行の文字が同じなら同じ行として探せるようにする
const lines = fs.readFileSync(ref, 'utf8').split(/\r?\n/);
// 出力の例は、行「出力の例(<ファイルの名前>):」の次の ```text のコードブロックにある。
const example = (fileName) => {
  const at = lines.indexOf(`出力の例(${fileName}):`);
  const open = lines.findIndex((l, i) => i > at && l === '```text');
  const close = lines.findIndex((l, i) => i > open && l === '```');
  if (at < 0 || open < 0 || close < 0) {
    console.error(`references/分割設計書の雛形と判定の基準.md に「出力の例(${fileName}):」のコードブロックがない。リファレンスの出力の例を直してから、もう一度実行してください。`);
    process.exit(2);
  }
  return lines.slice(open + 1, close).join('\n') + '\n';
};

const design = example('分割設計書.md');
const minutes = example('テストの見本/議事録.md');
fs.mkdirSync(path.join(out, 'テストの見本'), { recursive: true });
fs.writeFileSync(path.join(out, '分割設計書.md'), design);
fs.writeFileSync(path.join(out, 'テストの見本', '議事録.md'), minutes);
