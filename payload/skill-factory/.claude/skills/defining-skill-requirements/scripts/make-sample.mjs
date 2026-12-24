#!/usr/bin/env node
// 目的: リファレンスの章「要件定義書の雛形」と章「聞き取りの記録の形」が持つ、架空の依頼「請求書の金額の確認と経理への送付」の出力の例を写し、最終出力の見本(要件定義書と聞き取りの記録)を書く。日時と乱数を持たないので、流すたびに同じ中身になる。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトの 1 つ上の references/要件定義書の雛形と判定の基準.md、references/調査と語の定義.md
// 書くもの: <見本のフォルダ>/要件定義書.md、<見本のフォルダ>/聞き取りの記録.md
// 終了コード: 0 は見本を書いた。2 は引数の誤りか、リファレンスに出力の例がない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const refs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}

// 出力の例は、行「出力の例(<ファイルの名前>):」の次の ```text のコードブロックにある。
const example = (refName, fileName) => {
  // 改行の書き方(LF と CRLF)が違うリファレンスでも、行の文字が同じなら同じ行として探せるようにする
  const lines = fs.readFileSync(path.join(refs, refName), 'utf8').split(/\r?\n/);
  const at = lines.indexOf(`出力の例(${fileName}):`);
  const open = lines.findIndex((l, i) => i > at && l === '```text');
  const close = lines.findIndex((l, i) => i > open && l === '```');
  if (at < 0 || open < 0 || close < 0) {
    console.error(`references/${refName} に「出力の例(${fileName}):」のコードブロックがない。リファレンスの出力の例を直してから、もう一度実行してください。`);
    process.exit(2);
  }
  return lines.slice(open + 1, close).join('\n') + '\n';
};

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '要件定義書.md'), example('要件定義書の雛形と判定の基準.md', '要件定義書.md'));
fs.writeFileSync(path.join(out, '聞き取りの記録.md'), example('調査と語の定義.md', '聞き取りの記録.md'));
