#!/usr/bin/env node
// 目的: 調べる文書から曜日の付いた日付を集め、暦の曜日と比べ、食い違い、年が決まらない日付、読めない文書を並べた報告を標準出力に出す
// 引数: "<調べる文書>"(ファイルかフォルダのパス 1 つ。先頭の ~ は、ホームのフォルダに置き換える)
// 読むもの: <調べる文書> のファイルか、そのフォルダの下のすべての階層の .md、.markdown、.txt のファイル(名前が「.」で始まるファイル、.git と node_modules の中、シンボリックリンクを除く)
// 書くもの: なし(標準出力に、text のコードブロックで囲んだ報告。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は報告を出した(食い違いが 0 件のときも 0)。2 は引数の誤り。5 は調べる文書がないか、種類が違うか、フォルダの中の名前を読めない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 1 || args[0] === '') {
  stop(2, 'find-weekday-mismatches.mjs の引数が、調べる文書のパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/find-weekday-mismatches.mjs" "<調べる文書>" の形で、もう一度実行する。');
}
// 二重引用符で囲んだ引数の ~ はシェルが展開しないので、ここでホームのフォルダに置き換える
const root = args[0].replace(/^~(?=$|[\\/])/, os.homedir());
// 名前の途中の「.md」を拡張子と間違えないように末尾だけを見て、「.MD」のような大文字の拡張子も同じ種類として扱う
const isDocument = (name) => /\.(md|markdown|txt)$/i.test(name);
const SKIP_FOLDERS = new Set(['.git', 'node_modules']);

let stat;
try { stat = fs.statSync(root); } catch (e) {
  stop(5, `調べる文書 ${args[0]} を読めない(${e.code ?? e.message})。`, 'ファイルかフォルダのパスを確かめて、もう一度頼む。');
}
const files = [];
if (stat.isDirectory()) {
  const queue = [''];
  while (queue.length > 0) {
    const rel = queue.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch (e) {
      stop(5, `フォルダ ${path.join(args[0], rel)} の中の名前を読めない(${e.code ?? e.message})。`, 'フォルダの権限を確かめて、もう一度頼む。');
    }
    for (const e of entries) {
      const p = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) { if (!SKIP_FOLDERS.has(e.name)) queue.push(p); }
      else if (e.isFile() && !e.name.startsWith('.') && isDocument(e.name)) files.push({ label: p, full: path.join(root, p) });
    }
  }
  // 同じ文書なら、報告の並びが毎回同じになるようにする
  files.sort((a, b) => (a.label < b.label ? -1 : 1));
} else if (stat.isFile() && isDocument(root)) {
  files.push({ label: path.basename(root), full: root });
} else {
  stop(5, `${args[0]} は、フォルダでも、.md、.markdown、.txt のファイルでもない。`, '調べるファイルかフォルダのパスを書いて、もう一度頼む。');
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const ENGLISH = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
// 「Tue」「Tues」「Tuesday」のように、省いた形と省かない形のどちらの書き方も同じ曜日として読む
const EN = 'Sun(?:day)?|Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:r(?:s(?:day)?)?)?|Fri(?:day)?|Sat(?:urday)?';
const ERA = { 令和: 2018, 平成: 1988, 昭和: 1925 };

// 行の中の日付を、左から順に見つける。並びは、年号の日付か年、西暦の年月日、記号で区切った年月日、西暦の年だけ、月日、記号で区切った月日とする。
// 前後の数字と記号を除くのは、「12026/1/2」のような長い番号の一部を日付と読まないため。「年」の後ろの「間、前、後、目」を除くのは、「2000年前」のような期間の語を年と読まないため
const DATE = new RegExp([
  '(?<era>令和|平成|昭和)\\s*(?<eraYear>元|\\d{1,2})年(?:\\s*(?<m1>\\d{1,2})月\\s*(?<d1>\\d{1,2})日|(?<eraFiscal>度)?(?![間前後目]))',
  '(?<!\\d)(?<y2>\\d{4})年\\s*(?<m2>\\d{1,2})月\\s*(?<d2>\\d{1,2})日',
  '(?<![\\d/.-])(?<y3>\\d{4})(?<sep>[-/.])(?<m3>\\d{1,2})\\k<sep>(?<d3>\\d{1,2})(?!\\d)',
  '(?<!\\d)(?<yearOnly>(?:19|20|21)\\d{2})年(?<fiscal>度)?(?![間前後目])',
  '(?<!\\d)(?<m4>\\d{1,2})月\\s*(?<d4>\\d{1,2})日',
  '(?<![\\d/.-])(?<m5>\\d{1,2})/(?<d5>\\d{1,2})(?![\\d/])',
].join('|'), 'g');
// 「祝・月」の「祝」の後ろに区切りを求める。求めないと、「(祝日)」と「(休日)」の「日」を日曜日と読んでしまう
const IN_BRACKETS = new RegExp(`^\\s*[(\\[【〔]\\s*(?:(?:祝日?|休日?|振休)\\s*[・、,/\\s]\\s*)?(?:(?<ja>[日月火水木金土])(?:曜日?)?|(?<en>${EN})\\.?)(?=\\s*[)\\]】〕・、,/\\s祝休振])`, 'i');
// かっこのない漢字の曜日に「曜」を求めるのは、「30日水やり」の「水」を曜日と読まないため。英語の曜日の後ろに語の切れ目を求めるのは、「Month」を月曜日と読まないため
const BARE = new RegExp(`^(?:\\s*の?\\s*(?<ja>[日月火水木金土])曜日?|\\s+(?<en>${EN})\\b)`);

// 引用に元の文字を出せるように、文字の数を変えずに、全角の数字と記号を半角にそろえる
const narrow = (s) => s.replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ');

// 暦にない日付のときは null を返す
const dayNumber = (y, m, d) => {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.getTime() / 86400000 : null;
};
const weekdayOf = (y, m, d) => {
  const n = dayNumber(y, m, d);
  // 1970 年 1 月 1 日は木曜日
  return n === null ? null : (((n + 4) % 7) + 7) % 7;
};

const mismatches = [];
const undecided = [];
const unreadable = [];
let total = 0;

const checkDocument = ({ label, full }) => {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(full)); } catch (e) {
    unreadable.push(`${label}(${e.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? '文字コードが UTF-8 でない' : e.code ?? e.message})`);
    return;
  }
  let heading = null; // 前にある、月日を持たない年のうち最も後ろの年(見出しの「2026年」など)
  let last = null; // 前にある、年が決まった日付
  // 年のない日付の年の候補。見出しの年、前の日付と同じ年、前の日付に最も近くなる年の順に並べる
  const yearsFor = (m, d) => {
    const years = [];
    if (heading) years.push(heading.fiscal && m <= 3 ? heading.y + 1 : heading.y);
    if (last) {
      years.push(last.y);
      const base = dayNumber(last.y, last.m, last.d);
      const near = [-1, 0, 1].map((i) => last.y + i).filter((y) => dayNumber(y, m, d) !== null)
        .sort((a, b) => Math.abs(dayNumber(a, m, d) - base) - Math.abs(dayNumber(b, m, d) - base));
      if (near.length > 0) years.push(near[0]);
    }
    return [...new Set(years)];
  };
  // どの OS で保存した文書でも行の番号を正しく数えるために、3 種類の改行のどれでも行を分ける
  text.split(/\r\n|\n|\r/).forEach((raw, index) => {
    const line = narrow(raw);
    for (const match of line.matchAll(DATE)) {
      const g = match.groups;
      let year = Number(g.y2 ?? g.y3 ?? g.yearOnly ?? NaN);
      if (g.era) year = ERA[g.era] + (g.eraYear === '元' ? 1 : Number(g.eraYear));
      const month = Number(g.m1 ?? g.m2 ?? g.m3 ?? g.m4 ?? g.m5 ?? NaN);
      const day = Number(g.d1 ?? g.d2 ?? g.d3 ?? g.d4 ?? g.d5 ?? NaN);
      if (Number.isNaN(month)) { heading = { y: year, fiscal: Boolean(g.fiscal ?? g.eraFiscal) }; continue; }

      const end = match.index + match[0].length;
      const tail = line.slice(end).match(IN_BRACKETS) ?? line.slice(end).match(BARE);
      const hasYear = !Number.isNaN(year);
      if (hasYear && dayNumber(year, month, day) !== null) last = { y: year, m: month, d: day };
      if (!tail) continue;

      total += 1;
      const written = tail.groups.ja ? WEEKDAYS.indexOf(tail.groups.ja) : ENGLISH.indexOf(tail.groups.en.slice(0, 3).toLowerCase());
      // かっこの中に「・祝」のような語が続くときも、閉じるかっこまでを引用する
      const rest = raw.slice(end + tail[0].length).match(/^[^()（）\[\]［］【】〔〕]{0,20}[)）\]］】〕]/);
      const quote = raw.slice(match.index, end + tail[0].length) + (/^\s*[(\[【〔]/.test(tail[0]) && rest ? rest[0] : '');
      const found = { label, line: index + 1, quote };
      const years = hasYear ? [year] : yearsFor(month, day);
      if (years.length === 0) { undecided.push(found); continue; }
      const hit = years.find((y) => weekdayOf(y, month, day) === written);
      const settled = hit ?? years.find((y) => dayNumber(y, month, day) !== null);
      if (!hasYear && settled !== undefined) last = { y: settled, m: month, d: day };
      if (hit !== undefined) continue;
      const facts = years.map((y) => {
        const w = weekdayOf(y, month, day);
        return w === null ? `${y}年${month}月${day}日は、暦にない日付` : `${y}年${month}月${day}日は、${WEEKDAYS[w]}曜日`;
      });
      mismatches.push({ ...found, facts, source: hasYear ? '日付に書かれている' : '文書の前にある年か日付から補った' });
    }
  });
};
files.forEach(checkDocument);

// 見えない文字が名前か引用にあっても、報告の行が分かれないようにする
const show = (s) => s.replace(/[\u0000-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const place = (x) => `${show(x.label)} の ${x.line} 行目`;

const lines = [
  '日付と曜日の食い違い',
  `- 調べた文書: ${files.length - unreadable.length} 件`,
  `- 曜日の付いた日付: ${total} 件`,
  `- 食い違い: ${mismatches.length} 件`,
  `- 年が決まらない日付: ${undecided.length} 件`,
  `- 読めない文書: ${unreadable.length} 件`,
];
if (mismatches.length === 0) lines.push('', '食い違いは見つかりませんでした。');
mismatches.forEach((x, i) => {
  lines.push('', `${i + 1} 件目`, `- 場所: ${place(x)}`, `- 書かれた文字: 「${show(x.quote)}」`, `- 暦: ${x.facts.join('、')}`, `- 年: ${x.source}`);
});
if (undecided.length > 0) lines.push('', '年が決まらない日付', ...undecided.map((x) => `- ${place(x)}: 「${show(x.quote)}」`));
if (unreadable.length > 0) lines.push('', '読めない文書', ...unreadable.map((x) => `- ${show(x)}`));
const body = lines.join('\n');
// 引用に逆引用符が続いていても、コードブロックが途中で閉じないように、囲みを本文の中の並びより長くする
const fence = '`'.repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((m) => m[0].length + 1)));
console.log(`${fence}text\n${body}\n${fence}`);
