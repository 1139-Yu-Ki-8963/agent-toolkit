#!/usr/bin/env node
// 目的: リファレンス 検証の指示文.md の「委任の指示文」の章の空欄に、対象のファイルの一覧と規約集のファイルの一覧と前の回の保留の一覧を書き込み、返す書式を続けた指示文を作る
// 引数: "<一時フォルダのパス>" "<前の回の保留の一覧>"(ないときは「なし」)
// 読むもの: <一時フォルダのパス>/対象のスキル.json、このスクリプトの 1 つ上の references/検証の指示文.md
// 書くもの: <一時フォルダのパス>/委任の指示文.md
// 終了コード: 0 は書いた。1 は読むファイルがないか、形と違う。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, heldText, ...extra] = process.argv.slice(2);
if (!tmp || !heldText || extra.length > 0) stop(2, '引数が、一時フォルダのパスと前の回の保留の一覧の 2 つでない。', '2 つの値を渡して、もう一度実行する。');

const valuesFile = path.join(tmp, '対象のスキル.json');
let files;
try { files = JSON.parse(fs.readFileSync(valuesFile, 'utf8')).対象のファイルの一覧; } catch { stop(1, `${valuesFile} を JSON として読めない。`, 'check-in-db.mjs を実行してから、もう一度実行する。'); }
const held = heldText.replace(/\r\n/g, '\n').trimEnd();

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
// 返す書式は、節「### サブエージェントが返す書式」からファイルの終わりまで(コードブロックの中の見出しは、見出しとして読まない)
const fmt = lines.indexOf('### サブエージェントが返す書式');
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
// 規約集を自動で文脈に入れない環境でも検証できるように、規約集のファイルのパスを渡す
const rules = ['skill-writing-rule', 'skill-template-rule'].map((n) => path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'rules', 'skill-writing', n, `${n}.md`).split(path.sep).join('/'));
const blanks = [['<規約集のファイルのパスの一覧>', rules], ['<対象のファイルのパスの一覧>', files], ['<前の回の保留の一覧>', held.split('\n')]];
let body = lines.slice(open + 1, close);
for (const [blank, values] of blanks) {
  if (!body.some((l) => l.includes(blank))) stop(1, `${ref} の章「委任の指示文」に、空欄 ${blank} がない。`, 'スキルを入れ直してから、もう一度実行する。');
  body = fill(body, blank, values);
}
const format = lines.slice(fmt, fmtEnd < 0 ? lines.length : fmtEnd).join('\n').replace(/\s+$/, '');
fs.writeFileSync(path.join(tmp, '委任の指示文.md'), `${body.join('\n')}\n\n${format}\n`);
