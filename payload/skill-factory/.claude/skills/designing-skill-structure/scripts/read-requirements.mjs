#!/usr/bin/env node
// 目的: 要件定義書を読み、番号を除いた見出しの名前が「要求」「受入条件」「リスクに関わる要件」「要件」の 4 つの章と、読む小見出しと、表の見出しの列と、作業の順の表の行があるかを確かめ、集めた行と欄を JSON で出す
// 引数: "<要件定義書のパス>"
// 読むもの: <要件定義書のパス>
// 書くもの: なし(標準出力に、欄「全文」「作業の順の表の行」「ファイルの分け方」「入力の表の行」「出すものの表の行」「リスクに関わる要件」を持つ JSON を出す)
// 終了コード: 0 は読む章と小見出しと列と行がそろう。1 は読めないか、章か小見出しか列か作業の順の表の行がない(ないものの名前を標準エラーに出す)。2 は引数の誤り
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
// 改行の書き方(LF と CRLF)が違う文書でも、見出しの行を同じ文字として比べられるようにする
const lines = text.split(/\r?\n/);

// 「## 」の章を、番号(「1. 」の形)を除いた見出しの名前で分ける。
const chapters = {};
let cur = null;
for (const l of lines) {
  // 章の番号が変わっても、見出しの名前で同じ章を探せるように、先頭の番号を読み飛ばす
  const m = /^## (?:\d+\.\s*)?(.+)$/.exec(l);
  if (m) { cur = m[1].trim(); chapters[cur] = []; continue; }
  if (cur) chapters[cur].push(l);
}
// 章の中の「### 」の小見出しのうち、名前が head で始まるものの本文の行。
const sub = (body, head) => {
  const at = (body || []).findIndex((l) => l.startsWith(`### ${head}`));
  if (at < 0) return null;
  // 小見出しの本文は、次の章か小見出しの前で終わる。「####」の小さな見出しは本文に含める
  const end = body.findIndex((l, i) => i > at && /^#{2,3} /.test(l));
  return body.slice(at + 1, end < 0 ? body.length : end);
};
// 表の行のうち、見出しの行と区切りの行を除いた行。
const table = (body) => (body || []).filter((l) => l.trim().startsWith('|'));
const rows = (body) => table(body).slice(2);

const NAMES = ['要求', '受入条件', 'リスクに関わる要件', '要件'];
const missing = NAMES.filter((n) => !(n in chapters));
const work = rows(sub(chapters['要求'], '作業の順'));
// 読む小見出しと、その表の見出しの行が持つ列。抜けたまま読むと、行が 0 件の文書と見分けられない
const PARTS = [['要求', '作業の順', ['番号', '作業']], ['要求', 'ファイルの分け方', []], ['要件', '入力の表', ['入力の名前']], ['要件', '出すものの表', ['出すものの名前']]];
for (const [chapter, head, columns] of PARTS) {
  if (!(chapter in chapters)) continue;
  const body = sub(chapters[chapter], head);
  if (body === null) { missing.push(`章「${chapter}」の小見出し「${head}」`); continue; }
  const cells = (table(body)[0] ?? '').split('|').map((c) => c.trim());
  for (const c of columns) if (!cells.includes(c)) missing.push(`章「${chapter}」の「${head}」の列「${c}」`);
}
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
