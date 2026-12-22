#!/usr/bin/env node
// 目的: 依頼の文面(と、聞き取りの回答の文)から、業務の資料のパス、工程の選択、出力先のフォルダ、テストケースまでの依頼を読み取り(詳細設計の資料のパスも読み取る)、出力先の既定の値と、シナリオの JSON と HTML のパスを決めて、JSON で出す。
// 引数: "<作業フォルダ>" "<依頼の文面>" [--answer "<聞き取りの回答の文>"]...(2 回尋ねたときは、回答の順に 2 つ)
// 読むもの: 引数の文、業務の資料のパスが指すファイルかフォルダの有無(出力先の既定の値を決めるため)
// 業務の指定: 依頼の文の「<業務>と<業務>の結合の」「<業務>の総合テストの」「業務の指定は<業務>、<業務>」の業務を、読点、中黒、「と」で分けた文字列の配列(無いときは空の配列)。業務の資料にフォルダがあって業務が読めないときは、足りない項目に「業務の指定」を挙げる。「すべて」と書かれたときは、空の配列にして、挙げない。
// 詳細設計: パスの最後の名前に「詳細設計」を持つものは詳細設計の資料にする(業務の資料が 1 件も残らないときは、業務の資料のままにする)。依頼の文の中の、SKILL.md のパスと、このスキルのフォルダのパスは、業務の資料のパスに数えない
// 書くもの: なし(標準出力に JSON を 1 つ出す。依頼の文面にない項目は null、パスの一覧は空の配列)
// 終了コード: 0 は読み取れた。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fail = (msg, next) => { process.stderr.write(`理由: ${msg}\nユーザーが次にすること: ${next}\n`); process.exit(2); };
const args = process.argv.slice(2);
const answers = [];
for (let ai = args.indexOf('--answer'); ai >= 0; ai = args.indexOf('--answer')) { answers.push(args[ai + 1]); args.splice(ai, 2); }
const answer = answers.length > 0 ? answers.join('。\n') : null;
if (args.length !== 2 || answers.includes(undefined)) fail('引数が、node read-request.mjs <作業フォルダ> <依頼の文面> [--answer <回答の文>] の形でない', '引数をこの形にそろえて、もう一度実行する');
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
  const b = text.match(/([^\s。「」『』()（）]+?)の(?:結合|総合)(?:テスト)?の/);
  // 「このフォルダの」「資料の」のように、業務の名前でない語は読まない
  if (b) add(b[1].split(/から|[をにはがでもへ]/).pop());
  return out.filter((x) => !/(?:フォルダ|ファイル|資料)$/.test(x));
}
const ALL = /^すべて(?:の業務)?$/;
// 「すべて」は、業務の指定の位置に書かれたときだけ、全部の業務と読む(「資料をすべて読んで」は読まない)
const saysAll = (text, words) => words.some((w) => ALL.test(w)) || /(?:業務|対象)(?:の指定)?は[「『]?すべて|すべての業務|「すべて」/.test(text);
// 業務を尋ねた回答は、「返品」「返品と出荷です」のように名前だけのことがあるので、工程の語と言い添えを除いた残りを業務の名前にする
function bareBusiness(text) {
  return text.split(/[、,，・･。\s「」『』()（）]|と(?!する)/)
    .map((x) => x.replace(/^(?:業務(?:の指定)?は|工程は)/, '').replace(/(?:(?:の業務)?(?:で|を)?お願いします|です|だけ|で|の業務)+$/, '').trim())
    .filter((x) => x && !/^(?:の?(?:結合|総合)(?:テスト)?|テスト|シナリオ|候補|推奨|業務|資料|パス|工程|フォルダ|\d+)$/.test(x) && !/^の/.test(x));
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
  const named = designated(rest);
  return { business, detail, output, stage: words.length === 1 ? words[0] : null, cases: text.includes('テストケースまで'), designated: named.filter((x) => !ALL.test(x)), all: saysAll(rest, named), rest };
}
const isDir = (p) => {
  if (/[\/\\¥]$/.test(p)) return true;
  try { return fs.statSync(path.resolve(work, p)).isDirectory(); } catch { return false; }
};

const a = parse(request);
const b = answer === null ? { business: [], detail: [], output: null, stage: null, cases: false, designated: [], all: false, rest: '' } : parse(answer);
let business = a.business.length > 0 ? a.business : b.business;
const stage = a.stage || b.stage;
let detail = a.detail.length > 0 ? a.detail : b.detail;
// パスの最後の名前に「詳細設計」を持つものは、詳細設計の資料にする。業務の資料が 1 件も残らないときは、そのままにする
const isDetailName = (p) => p.replace(/[\/\\¥]+$/, '').split(/[\/\\¥]/).pop().includes('詳細設計');
const moved = business.filter(isDetailName);
if (moved.length > 0 && moved.length < business.length) {
  business = business.filter((p) => !isDetailName(p));
  detail = [...detail, ...moved];
}
const hasFolder = business.some(isDir);
let designatedWords = a.designated.length > 0 ? a.designated : b.designated;
let all = a.all || b.all;
// 依頼の文で業務が読めず、資料がフォルダのときは、回答は業務を尋ねた答えなので、名前だけの回答も読む
if (answer !== null && hasFolder && designatedWords.length === 0 && !all) {
  const bare = bareBusiness(b.rest);
  if (bare.some((w) => ALL.test(w))) all = true;
  else designatedWords = bare;
}
if (all) designatedWords = [];
const output = a.output || b.output;
const cases = a.cases || b.cases;

const missing = [];
if (business.length === 0) missing.push('業務の資料のパス');
if (!stage) missing.push('工程の選択');
if (hasFolder && designatedWords.length === 0 && !all) missing.push('業務の指定');

let finalOutput = null;
if (business.length > 0) {
  if (output) finalOutput = output;
  else {
    // 出力先の既定の値は、1 件目の業務の資料があるフォルダ(1 件目がフォルダのときは、そのフォルダ)とする
    const first = business[0];
    finalOutput = isDir(first) ? first : path.dirname(first);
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
