#!/usr/bin/env node
// 目的: 依頼の文面(と、聞き取りの回答の文)から、この定義のファイル、業務の名前、工程、出力先のフォルダ、テストケースまでの依頼を読み取り、シナリオの JSON と HTML のパスを決めて、JSON で出す。パスは空白とかっこを含めて読む。
// 引数: "<作業フォルダ>" "<依頼の文面>" [--answer "<聞き取りの回答の文>"]...
// 読むもの: 引数の文、入力の定義の候補のファイルの有無
// 書くもの: なし(標準出力に JSON を 1 つ出す。依頼の文面にない項目は null)
// 終了コード: 0 は読み取れた。2 は引数の誤り
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const fail = (msg, next) => { process.stderr.write(`${止まる文(msg, next)}\n`); process.exit(2); };

// 欄の見出しの語。値の終わりは、句読点、改行、ほかの見出しの語とする
const LABEL = {
  // 依頼の書き方は人によって違うので、助詞の「は」とコロン、「のパス」などの言い添えのどれでも、同じ欄として読む
  定義: /(?:入力の定義|定義)(?:の\s*JSON)?(?:のパス|のファイル)?\s*(?:は|[:：])\s*/g,
  出力先: /出力先(?:のフォルダ)?\s*(?:は|[:：])\s*/g,
  業務: /業務(?:の名前|の指定)?\s*(?:は|[:：])\s*/g,
  工程: /工程\s*(?:は|[:：])\s*/g,
};
// 句読点なしで次の欄が続く依頼で、次の欄の見出しを値に混ぜないようにする
const NEXT_LABEL = /(?:入力の定義|定義(?:の\s*JSON|のパス|のファイル)?|業務(?:の名前|の指定)?|工程|出力先(?:のフォルダ)?)\s*(?:は|[:：])/;
const QUOTE = { '「': '」', '『': '』', '"': '"', '\'': '\'', '`': '`' };

// 値の後ろの言い添え(「で作って」「です」など)
const TAIL = /\s*(?:(?:で|に|へ)?\s*(?:作って|作成して|出力して|書いて|出して)(?:ください)?|(?:で|を)?お願い(?:します|いたします)?|(?:に|と)して(?:ください)?|です|とする|にする|だけ|で)$/;
export function cleanValue(s) {
  let v = String(s).trim();
  for (let next = v.replace(TAIL, '').trim(); next && next !== v; next = v.replace(TAIL, '').trim()) v = next;
  return v;
}
const trimTail = cleanValue;

// 読点で分かれた続きが、同じ出力先のフォルダの名前の一部かを返す
function continuesPath(head, part, work) {
  // 区切りで終わるフォルダ、ほかの欄の見出し、工程の語のあとは、フォルダの名前の続きではない
  if (/[\/\\]\s*$/.test(head) || NEXT_LABEL.test(part) || /^\s*(?:結合|総合)/.test(part)) return false;
  const seg = cleanValue(part);
  // .json は入力の定義のパスなので、出力先の名前につなげない
  if (!seg || /\.json$/i.test(seg)) return false;
  // ひらがなか空白を含む続きは依頼の文であることが多いので、実在するフォルダのときだけ名前の続きにする
  return /[\/\\]/.test(seg) || !/[\p{Script=Hiragana}\s]/u.test(seg) || (work !== undefined && fs.existsSync(path.resolve(work, `${head.trim()}、${seg}`)));
}

// 読点で区切った並びを、出力先のフォルダの名前の続きをつないで返す
function joinPaths(parts, work) {
  const out = [];
  for (const part of parts) {
    const head = out.at(-1);
    // 区切りを持つ語だけをフォルダとみなし、業務の名前の並びをつなげない
    if (head !== undefined && /[\/\\]/.test(head) && continuesPath(head, part, work)) out[out.length - 1] = `${head}、${part}`;
    else out.push(part);
  }
  return out;
}

// text の at の位置から、値を 1 つ取る。引用の記号で始まるときは、対の記号まで
function valueAt(text, at, kind, work) {
  const rest = text.slice(at);
  const close = QUOTE[rest[0]];
  if (close) {
    const end = rest.indexOf(close, 1);
    if (end > 0) return { value: rest.slice(1, end), from: at, to: at + end + 1 };
  }
  if (kind === '定義') {
    // パスは空白や読点を含んでよいので、区切りの文字でなく、最初の .json までを取る
    const m = rest.match(/^[^\n]*?\.json(?![A-Za-z0-9])/i);
    if (m) return { value: m[0].trim(), from: at, to: at + m[0].length };
  }
  // 出力先の名前は読点を含むことがあるので、読点では切らず、このあとの処理で続きかを決める
  const stop = rest.search(kind === '出力先' ? /[。\n]/ : /[。、\n]/);
  let cut = stop < 0 ? rest : rest.slice(0, stop);
  if (kind === '出力先') {
    const parts = cut.split('、');
    let taken = parts[0];
    for (const part of parts.slice(1)) {
      if (!continuesPath(taken, part, work)) break;
      taken += `、${part}`;
    }
    cut = taken;
  }
  const label = cut.search(NEXT_LABEL);
  if (label > 0) cut = cut.slice(0, label);
  return { value: cut.trim(), from: at, to: at + cut.length };
}

function labeled(text, key, work) {
  const m = [...text.matchAll(LABEL[key])][0];
  return m ? { ...valueAt(text, m.index + m[0].length, key, work), from: m.index } : null;
}

const SQL = () => path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり', 'まとめ.sql/足りない項目.sql');
// 業務の候補を受けるかと、2 つ以上かは、決まり/まとめ.sql/足りない項目.sql が決める
const judgeBusiness = (候補) => judgeSync({ rules: SQL(), inputs: { 読み取り: { 中身: {} }, 候補: { 中身: 候補 } } }).出す物.業務;

export function parse(text, work) {
  let rest = text;
  const cut = (hit) => { rest = rest.slice(0, hit.from) + ' '.repeat(hit.to - hit.from) + rest.slice(hit.to); };
  let definition = null;
  let output = null;
  const d = labeled(text, '定義');
  // 「定義は」の後ろが .json でない文は、入力の定義のパスを述べた文ではない
  if (d && /\.json$/i.test(d.value)) { definition = d.value; cut(d); }
  const o = labeled(rest, '出力先', work);
  if (o && o.value) { output = trimTail(o.value); cut(o); }
  if (!definition) {
    // 見出しの語が無いときは、引用の記号で囲んだ .json、次に、実在する .json、次に、空白を含まない .json
    const quoted = [...rest.matchAll(/[「『"'`]([^」』"'`\n]+\.json)[」』"'`]/gi)][0];
    const bare = [...rest.matchAll(/[^\s、。「」『』"'`]*\.json/gi)][0];
    let hit = quoted ? { value: quoted[1], from: quoted.index, to: quoted.index + quoted[0].length } : null;
    if (!hit && bare) {
      const end = bare.index + bare[0].length;
      // 空白を含むパスは、前の区切りから伸ばして、実在するいちばん長いものにする
      const head = rest.slice(0, end).search(/[^。、\n]*$/);
      for (let i = head; i <= bare.index && !hit; i++) {
        const c = rest.slice(i, end).trim();
        if (c && fs.existsSync(path.resolve(work, c))) hit = { value: c, from: i, to: end };
      }
      hit ??= { value: bare[0], from: bare.index, to: end };
    }
    if (hit) { definition = hit.value; cut(hit); }
  }
  const definitionEnd = definition ? text.indexOf(definition) + definition.length : -1;
  let business = null;
  let many = false;
  const b = labeled(rest, '業務');
  if (b && b.value) {
    const v = cleanValue(b.value);
    // 並べる記号と、後ろに文字が続く「と」で分ける
    const parts = v.split(/[、,，・･]|と(?=[^\s])/).filter(Boolean);
    many = Boolean(judgeBusiness({ 分け: parts }).多い);
    business = many ? null : v;
    cut(b);
  } else {
    // 「業務は」の見出しが無い依頼では、工程の語の直前の名前を業務とみなす
    const m = rest.match(/([^\s、。「」『』()（）]+?)の(?:結合|総合)(?:テスト)?の/);
    if (m) {
      // 名前の中の「も」「に」などでは切らない。この定義のファイルの名前の直後の助詞と、「定義で」のような言い添えだけを除く
      let v = m[1].split(/から|を使って|を使い|(?:定義|資料|ファイル)(?:で|を|の)|を(?:基に|元に|もとに)?/).pop();
      // この定義のファイルの名前の直後の言い添えは、まとまりとして除く。名前の中の 1 文字の助詞では切らない
      const after = m.index - definitionEnd;
      // 名前の先頭の文字を助詞と取り違えないように、この定義のファイルの名前の直後だけで、言い添えを外す
      if (definitionEnd > 0 && after >= 0 && after <= 1) v = v.replace(/^(?:をもとに|を基に|を元に|に基づいて|に基づき|に沿って|に従って|に従い|を使って|を使い|を参照して|から|で|の|に|は)/, '');
      const judged = judgeBusiness({ 名前: v });
      if (judged.受ける) {
        // 業務が 2 つ以上のときは、片方を選ばずに聞き取りに回す
        many = Boolean(judged.多い);
        business = many ? null : v;
      }
    }
  }
  let stage = null;
  const s = labeled(rest, '工程');
  if (s && ['結合', '総合'].some((w) => s.value.startsWith(w))) stage = s.value.slice(0, 2);
  else {
    const words = ['結合', '総合'].filter((w) => rest.includes(w));
    if (words.length === 1) stage = words[0];
  }
  return { definition, business, many, stage, output, cases: text.includes('テストケースまで'), rest };
}

// 見出しの語を持たない回答は、尋ねた項目の値そのものとして読む
function bare(answer, found, work) {
  const out = {};
  // 見出しの語の無い回答は、句点と改行と読点ごとに、別の項目の答えとして読む
  const lines = answer.split(/[。\n]/).flatMap((x) => joinPaths(x.split('、'), work));
  for (const line of lines.map((x) => x.trim()).filter(Boolean)) {
    // 回答を囲む引用の記号は、値の一部ではないので外す
    const v = line.replace(/^[「『"'`](.*)[」』"'`]$/, '$1');
    // 見出しの語が無いので、拡張子、工程の語、フォルダの区切りの順に、間違えにくい手がかりから項目を決める
    if (/\.json$/i.test(v)) out.definition ??= v;
    else if (/^(?:結合|総合)(?:テスト)?$/.test(v)) out.stage ??= v.slice(0, 2);
    else if (/[\/\\]/.test(v)) out.output ??= trimTail(v);
    else if (!found.business) out.business ??= cleanValue(v).replace(/の業務$/, '');
    else if (!found.output) out.output ??= v;
  }
  return out;
}

function main(argv) {
  const args = [...argv];
  const answers = [];
  for (let i = args.indexOf('--answer'); i >= 0; i = args.indexOf('--answer')) answers.push(args.splice(i, 2)[1]);
  if (args.length !== 2 || answers.includes(undefined)) fail('引数が、node read-request.mjs <作業フォルダ> <依頼の文面> [--answer <回答の文>] の形でない', '引数をこの形にそろえて、もう一度実行する');
  const [work, request] = args;
  const got = parse(request, work);
  for (const answer of answers) {
    const a = parse(answer, work);
    // g の付いた正規表現は前に探した位置を覚えるので、同じ式を作り直して、先頭から探す
    const hasLabel = Object.values(LABEL).some((re) => new RegExp(re.source).test(answer));
    const b = hasLabel ? {} : bare(answer, got, work);
    for (const k of ['definition', 'business', 'stage', 'output']) got[k] ??= (hasLabel ? a[k] : b[k] ?? a[k]) ?? null;
    got.cases ||= a.cases;
  }
  // 出力先と業務の名前を使える形にする決まりと、足りない項目は、決まり/まとめ.sql/足りない項目.sql が持つ
  const read = { 定義: got.definition, 業務: got.business, 工程: got.stage, 出力: got.output };
  const { 除く字数, 業務を使う, 足りない: missing } = judgeSync({ rules: SQL(), inputs: { 読み取り: { 中身: read } } }).出す物.答え;
  const output = got.output ? got.output.slice(0, got.output.length - 除く字数) : null;
  const business = 業務を使う ? got.business : null;
  const folder = output && business ? path.join(output, business) : null;
  const file = (ext) => (folder && got.stage ? path.join(folder, `シナリオ-${got.stage}.${ext}`) : null);
  process.stdout.write(JSON.stringify({
    この定義のファイル: got.definition,
    業務の名前: business,
    業務が2つ以上: got.many && !business,
    工程の選択: got.stage,
    出力先のフォルダ: output,
    テストケースまでの依頼: got.cases ? '頼まれた' : '頼まれていない',
    足りない項目: missing,
    書くフォルダ: folder,
    'シナリオの JSON のパス': file('json'),
    'シナリオの HTML のパス': file('html'),
  }, null, 2) + '\n');
}

if (直接か(import.meta.url)) main(process.argv.slice(2));
