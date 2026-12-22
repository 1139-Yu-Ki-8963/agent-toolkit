#!/usr/bin/env node
// 目的: 依頼の文面(と、聞き取りの回答の文)から、業務の資料のパス、工程の選択、出力先のフォルダ、テストケースまでの依頼を読み取り(詳細設計の資料のパスも読み取る)、出力先の既定の値と、シナリオの JSON と HTML のパスを決めて、JSON で出す。
// 引数: "<作業フォルダ>" "<依頼の文面>" [--answer "<聞き取りの回答の文>"]
// 読むもの: 引数の文、業務の資料のパスが指すファイルかフォルダの有無(出力先の既定の値を決めるため)
// 業務の指定(任意): 依頼の文の「<業務>と<業務>の結合の」「業務の指定は<業務>、<業務>」の業務を、読点、中黒、「と」で分けた文字列の配列(無いときは空の配列)。依頼の文の中の、SKILL.md のパスと、このスキルのフォルダのパスは、業務の資料のパスに数えない
// 書くもの: なし(標準出力に JSON を 1 つ出す。依頼の文面にない項目は null、パスの一覧は空の配列)
// 終了コード: 0 は読み取れた。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fail = (msg, next) => { process.stderr.write(`理由: ${msg}\nユーザーが次にすること: ${next}\n`); process.exit(2); };
const args = process.argv.slice(2);
const ai = args.indexOf('--answer');
let answer = null;
if (ai >= 0) { answer = args[ai + 1]; args.splice(ai, 2); }
if (args.length !== 2 || answer === undefined) fail('引数が、node read-request.mjs <作業フォルダ> <依頼の文面> [--answer <回答の文>] の形でない', '引数をこの形にそろえて、もう一度実行する');
const [work, request] = args;

// パスは、「/」か「\」か「¥」を含む語とする。語は、空白、読点、句点、括弧、かぎ括弧で終わる
const PATH_RE = /[^\s、。,，「」『』()（）]*[\/\\¥][^\s、。,，「」『』()（）]*/g;
// ファイルの拡張子(.md か .txt)の直後に日本語の助詞が続くときは、拡張子の後ろでパスを終える
const EXT_RE = /^(.*?\.(?:md|txt))(?![A-Za-z0-9._\/\\¥-]).*$/i;

// このスキルのフォルダ。依頼の文の中の、SKILL.md のパスと、このスキルのフォルダのパスは、入力の資料のパスに数えない
const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isSkillPath = (p) => /(^|[\/\\¥])SKILL\.md$/i.test(p) || p.includes('designing-business-flow-test-scenarios') || (path.isAbsolute(p) && path.resolve(p).startsWith(SKILL_DIR));
// 業務の指定。「業務の指定は<業務>、<業務>」を先に読み、なければ「<業務>と<業務>の結合の」「<業務>の総合の」の <業務> を読む。語は、読点、中黒、「と」で分ける
function designated(text) {
  const out = [];
  const add = (s) => s.split(/[、,，・･]|と/).map((x) => x.trim().replace(/(?:です|とする|にする|だけ|で)$/, '')).filter(Boolean).forEach((x) => { if (!out.includes(x)) out.push(x); });
  const a = text.match(/業務の指定は([^。\n]+)/);
  if (a) { add(a[1]); return out; }
  const b = text.match(/([^\s、。「」『』()（）]+?)の(?:結合|総合)の/);
  if (b) add(b[1].split(/[をにはがでもへ]/).pop());
  return out;
}

// 「詳細設計は <パス>、<パス>」の直後に並ぶパスは、詳細設計の資料のパスにする(区切りは、空白、読点、「と」)
const DETAIL_RE = /詳細設計(?:の資料)?は[、,，]?/g;
function detailStarts(text) {
  return [...text.matchAll(DETAIL_RE)].map((m) => m.index + m[0].length);
}

function parse(text) {
  const business = [];
  const detail = [];
  const starts = detailStarts(text);
  let detailEnd = -1;
  let output = null;
  let rest = text;
  for (const m of text.matchAll(PATH_RE)) {
    const p = m[0].replace(EXT_RE, '$1');
    if (isSkillPath(p)) { rest = rest.replace(m[0], ' '); continue; }
    // 「出力先」の語の直後(6 字以内)のパスだけを、出力先のフォルダにする
    const before = text.slice(Math.max(0, m.index - 6), m.index);
    const lead = starts.find((s) => s <= m.index && /^[\s「『]*$/.test(text.slice(s, m.index)));
    const follows = detailEnd >= 0 && /^[\s、,，と」』「『]*$/.test(text.slice(detailEnd, m.index));
    if (before.includes('出力先')) output = p;
    else if (lead !== undefined || follows) { detail.push(p); detailEnd = m.index + p.length; }
    else business.push(p);
    rest = rest.replace(m[0], ` ${m[0].slice(p.length)}`); // 拡張子のあとに続いた文字は、工程の語を探す文に残す
  }
  // 工程の語は、パスを除いた文で数える。「結合」「総合」のどちらか 1 つだけがあるときだけ値にする
  const words = ['結合', '総合'].filter((w) => rest.includes(w));
  return { business, detail, output, stage: words.length === 1 ? words[0] : null, cases: text.includes('テストケースまで'), designated: designated(rest) };
}

const a = parse(request);
const b = answer === null ? { business: [], detail: [], output: null, stage: null, cases: false, designated: [] } : parse(answer);
const designatedWords = a.designated.length > 0 ? a.designated : b.designated;
const business = a.business.length > 0 ? a.business : b.business;
const stage = a.stage || b.stage;
const detail = a.detail.length > 0 ? a.detail : b.detail;
const output = a.output || b.output;
const cases = a.cases || b.cases;

const missing = [];
if (business.length === 0) missing.push('業務の資料のパス');
if (!stage) missing.push('工程の選択');

let finalOutput = null;
if (business.length > 0) {
  if (output) finalOutput = output;
  else {
    // 出力先の既定の値は、1 件目の業務の資料があるフォルダ(1 件目がフォルダのときは、そのフォルダ)とする
    const first = business[0];
    let isDir = /[\/\\¥]$/.test(first);
    try { isDir = fs.statSync(path.resolve(work, first)).isDirectory(); } catch { /* 無いパスは、末尾の区切りで決める */ }
    finalOutput = isDir ? first : path.dirname(first);
  }
  // 出力先のフォルダの末尾のスラッシュと円記号を除き、「出力先/」と「出力先」を同じフォルダとして扱うため、末尾の区切りを置き換える。
  finalOutput = finalOutput.replace(/[\/\\¥]+$/, '') || '.';
}
const out = {
  業務の資料のパス: business,
  詳細設計の資料のパス: detail,
  業務の指定: designatedWords,
  工程の選択: stage,
  出力先のフォルダ: output,
  テストケースまでの依頼: cases ? '頼まれた' : '頼まれていない',
  足りない項目: missing,
  確定した出力先のフォルダ: finalOutput,
  'シナリオの JSON のパス': finalOutput && stage ? path.join(finalOutput, `シナリオ-${stage}.json`) : null,
  'シナリオの HTML のパス': finalOutput && stage ? path.join(finalOutput, `シナリオ-${stage}.html`) : null,
};
process.stdout.write(JSON.stringify(out, null, 2) + '\n');
