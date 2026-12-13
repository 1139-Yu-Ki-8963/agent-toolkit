#!/usr/bin/env node
// 目的: step 3-1 で、要件定義書を読み、番号を除いた見出しの名前が「要求」「受入条件」「リスクに関わる要件」「要件」の 4 つの章と、章「要求」の作業の順の表の行があるかを確かめ、集めた行と欄を JSON で出す
// 引数: "<要件定義書のパス>"
// 読むもの: <要件定義書のパス>
// 書くもの: なし(標準出力に、欄「全文」「作業の順の表の行」「ファイルの分け方」「入力の表の行」「出すものの表の行」「リスクに関わる要件」を持つ JSON を出す)
// 終了コード: 0 は 4 つの章と作業の順の表の行がある。1 は読めないか、章か作業の順の表の行がない。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length > 0) stop(2, 'read-requirements.mjs の引数が、要件定義書のパスの 1 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');
let text;
try {
  text = fs.readFileSync(file, 'utf8');
} catch {
  stop(1, `${file} を読めない。`, '要件定義書のパスを確かめてから、もう一度実行する。');
}
const lines = text.split(/\r?\n/);

// 「## 」の章を、番号(「1. 」の形)を除いた見出しの名前で分ける。
const chapters = {};
let cur = null;
for (const l of lines) {
  const m = /^## (?:\d+\.\s*)?(.+)$/.exec(l);
  if (m) { cur = m[1].trim(); chapters[cur] = []; continue; }
  if (cur) chapters[cur].push(l);
}
// 章の中の「### 」の小見出しのうち、名前が head で始まるものの本文の行。
const sub = (body, head) => {
  const at = (body || []).findIndex((l) => l.startsWith(`### ${head}`));
  if (at < 0) return [];
  const end = body.findIndex((l, i) => i > at && /^#{2,3} /.test(l));
  return body.slice(at + 1, end < 0 ? body.length : end);
};
// 表の行のうち、見出しの行と区切りの行を除いた行。
const rows = (body) => {
  const t = body.filter((l) => l.trim().startsWith('|'));
  return t.slice(2);
};

const NAMES = ['要求', '受入条件', 'リスクに関わる要件', '要件'];
const missing = NAMES.filter((n) => !(n in chapters));
const work = rows(sub(chapters['要求'], '作業の順'));
if (work.length === 0) missing.push('作業の順の表の行');
if (missing.length > 0) stop(1, `要件定義書に ${missing.join('、')} がない。`, 'defining-skill-requirements で要件定義書を作り直してから、もう一度実行する。');

const trim = (ls) => ls.join('\n').trim();
console.log(JSON.stringify({
  全文: text,
  作業の順の表の行: work,
  ファイルの分け方: trim(sub(chapters['要求'], 'ファイルの分け方')),
  入力の表の行: rows(sub(chapters['要件'], '入力の表')),
  出すものの表の行: rows(sub(chapters['要件'], '出すものの表')),
  リスクに関わる要件: trim(chapters['リスクに関わる要件']),
}, null, 2));
