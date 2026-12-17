#!/usr/bin/env node
// 目的: 標準入力の前の回の保留の一覧を <一時フォルダのパス>/前の回の保留の一覧.md に書き、リファレンス 検証の指示文.md の「委任の指示文」の章の指示文の空欄に、対象のファイルの一覧と前の回の保留の一覧を書き込み、その後ろに「サブエージェントが返す書式」の章を続けた委任の指示文を出す(step 3-6)
// 引数: "<一時フォルダのパス>"
// 読むもの: 標準入力(前の回の保留の一覧。「なし」の 1 行か空のときは「なし」)、<一時フォルダのパス>/手順の進め方の値.json の「対象のファイルの一覧」、このスクリプトの 1 つ上の references/検証の指示文.md
// 書くもの: <一時フォルダのパス>/前の回の保留の一覧.md(標準入力のまま)。標準出力に、委任の指示文の全文。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は委任の指示文を出した。1 は読むファイルがないか、形と違うか、前の回の保留の一覧のファイルを書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, ...extra] = process.argv.slice(2);
if (!tmp || extra.length > 0) {
  stop(2, 'make-check-prompt.mjs の引数が、一時フォルダのパスの 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/make-check-prompt.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
}

const valuesFile = path.join(tmp, '手順の進め方の値.json');
let files;
try {
  files = JSON.parse(fs.readFileSync(valuesFile, 'utf8'))['対象のファイルの一覧'];
} catch {
  stop(1, `${valuesFile} を JSON として読めない。`, 'step 3-2 から next.mjs を実行し直してから、もう一度実行する。');
}
if (!Array.isArray(files) || files.length === 0 || !files.every((f) => typeof f === 'string' && f !== '')) {
  stop(1, `${valuesFile} の「対象のファイルの一覧」が、1 件以上のパスの並びでない。`, 'step 3-2 から next.mjs を実行し直してから、もう一度実行する。');
}
const heldFile = path.join(tmp, '前の回の保留の一覧.md');
let input = '';
try {
  input = fs.readFileSync(0, 'utf8');
} catch {
  input = '';
}
try {
  fs.writeFileSync(heldFile, input);
} catch {
  stop(1, `${heldFile} に書けない。`, `${tmp} に書けるかを確かめてから、もう一度実行する。`);
}
let held = input.replace(/\r\n/g, '\n').replace(/\s+$/, '');
if (held === '') held = 'なし';

const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '検証の指示文.md');
let lines;
try {
  lines = fs.readFileSync(ref, 'utf8').replace(/\r\n/g, '\n').split('\n');
} catch {
  stop(1, `${ref} を読めない。`, 'スキルを入れ直してから、もう一度実行する。');
}
// 指示文は、章「## 委任の指示文」の中の最初の ```text のコードブロックにある
const at = lines.indexOf('## 委任の指示文');
const open = lines.findIndex((l, i) => i > at && l === '```text');
const close = lines.findIndex((l, i) => i > open && l === '```');
// 返す書式は、章「## サブエージェントが返す書式」の見出しから、コードブロックの外の次の「## 」の見出しかファイルの終わりの前まで
// (返す書式のコードブロックは、見出し「## 雛形の照合」の行を持つので、コードブロックの中の行を見出しとして読まない)
const fmt = lines.indexOf('## サブエージェントが返す書式');
let inFence = false;
const fmtEnd = lines.findIndex((l, i) => {
  if (i <= fmt) return false;
  if (l.startsWith('```')) inFence = !inFence;
  return !inFence && l.startsWith('## ');
});
if (at < 0 || open < 0 || close < 0 || fmt < 0) stop(1, `${ref} に、章「委任の指示文」のコードブロックか、章「サブエージェントが返す書式」がない。`, 'スキルを入れ直してから、もう一度実行する。');

// 空欄の行は、空欄の前の字下げを残し、値の 1 行ごとに同じ字下げを付けた行に置き換える
const fill = (body, blank, values) => body.flatMap((l) => {
  const i = l.indexOf(blank);
  if (i < 0) return [l];
  const indent = l.slice(0, i);
  return values.map((v) => `${indent}${v}`);
});
const blanks = [['<対象のファイルのパスの一覧(1 行に 1 つ)>', files], ['<前の回の保留の一覧>', held.split('\n')]];
let body = lines.slice(open + 1, close);
for (const [blank, values] of blanks) {
  if (!body.some((l) => l.includes(blank))) stop(1, `${ref} の章「委任の指示文」に、空欄 ${blank} がない。`, 'スキルを入れ直してから、もう一度実行する。');
  body = fill(body, blank, values);
}
const format = lines.slice(fmt, fmtEnd < 0 ? lines.length : fmtEnd).join('\n').replace(/\s+$/, '');
process.stdout.write(`${body.join('\n')}\n\n${format}\n`);
