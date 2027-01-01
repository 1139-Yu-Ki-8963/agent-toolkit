#!/usr/bin/env node
// 目的: 調べる場所の文書の見出しを上から順に取り出し、1 つ前の見出しのレベルと比べて、見出しの階層の飛びの一覧を表示する
// 引数: "<調べる場所>"
// 読むもの: 調べる場所の、拡張子が .md か .markdown の文書(フォルダのときは下の全階層。名前が . で始まるフォルダと node_modules を除く)
// 書くもの: なし
// 終了コード: 0 は一覧を出した(飛びが 0 件のときも 0)。1 は引数の誤りか、調べられない(場所がない、文書でない、文書が 0 件、読めない)
import fs from 'node:fs';
import path from 'node:path';

const ASK_AGAIN = '調べる文書かフォルダのパスを確かめて書き、もう一度頼む。';
const FIX_ACCESS = '読めないファイルかフォルダの権限とリンク先を確かめて、もう一度頼む。';
// Windows でも同じ一覧になるように、パスの区切りを / にそろえる
const slash = (p) => p.split(path.sep).join('/');
// 拡張子が .MD の文書も集めるために、大文字と小文字を区別しない
const isDocument = (name) => /\.(?:md|markdown)$/i.test(name);

// 読めない場所を知らせずに飛ばすと、飛びがないように見えるので、読めないときは止まる
const readOrEnd = (read, file) => {
  try { return read(); } catch (e) {
    console.error(`理由: ${slash(file)} を読めない(${e.code ?? e.message})。\nユーザーが次にすること: ${FIX_ACCESS}`); process.exit(1);
  }
};

const collectDocuments = (dir) => readOrEnd(() => fs.readdirSync(dir, { withFileTypes: true }), dir).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name.startsWith('.') || entry.name === 'node_modules' ? [] : collectDocuments(full);
  // シンボリックリンクはリンク先を見ないとファイルか分からないので、リンク先の種類を確かめる
  return isDocument(entry.name) && readOrEnd(() => fs.statSync(full), full).isFile() ? [full] : [];
});

const indentOf = (text) => text.length - text.trimStart().length;
// 字下げの深さを空白の数で比べるために、行の先頭のタブを、4 の倍数の位置までの空白に直す
const expandTabs = (text) => {
  let head = '';
  let i = 0;
  for (; text[i] === ' ' || text[i] === '\t'; i += 1) head += text[i] === ' ' ? ' ' : ' '.repeat(4 - (head.length % 4));
  return head + text.slice(i);
};

// Markdown では、字下げが空白 4 つ以上の行はコードになるので、記号は字下げ 3 つまでの行だけで見分ける
const QUOTE = /^ {0,3}>[ \t]?/;
// Markdown が番号付きの項目と認めるのは 9 桁までなので、10 桁以上の数字で始まる行は文として読む
const LIST_MARK = /^( {0,3}(?:[-*+]|\d{1,9}[.)]))([ \t]+|$)/;
// #タグ のように # のすぐ後ろに文字が続く行は見出しでないので、後ろに空白か行の終わりを求める
const SHARP = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
// 文の下に = か - だけを並べた行は、上の文をレベル 1 か 2 の見出しにする
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/;
// ``` の後ろに ` があるときは、1 行で閉じるコードなので、コードブロックの始まりにしない
const FENCE = /^ {0,3}(?:(`{3,})[^`]*|(~{3,}).*)$/;
// 同じ記号を 3 つ以上並べた区切りの線は、箇条書きの記号と同じ字で始まるので、先に見分ける
const RULE = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
// 表の 2 行目の、列を区切る行。この行を持つ段落は表なので、下の線を見出しの線とみなさない
const TABLE_LINE = /^(?=.*\|)[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
// リンク先の定義だけの行は、画面に出ないので、下線の見出しの文にならない
const DEFINITION = /^[ \t]*\[[^\]]+\]:[ \t]*\S/;

// 先頭の設定の中の # は見出しでないので、設定の行の数を求めて飛ばす。設定は --- で始まり、--- か ... で終わる
const frontMatterLines = (lines) => {
  if (!/^---[ \t]*$/.test(lines[0])) return 0;
  const end = lines.findIndex((l, n) => n > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(l));
  // 先頭の --- は区切りの線のこともあるので、最初の行が「名前:」の形のときだけ、設定とみなす
  const first = lines.slice(1, Math.max(end, 1)).find((l) => l.trim() !== '' && !l.startsWith('#'));
  return end > 0 && first !== undefined && /^["']?[\p{L}\p{N}_-]+["']?[ \t]*:/u.test(first) ? end + 1 : 0;
};

// コメントの始まりの文字を、1 行の中のコードに書いた文と見分けるために、コードを除いてから探す
const opensComment = (text) => {
  const plain = text.replace(/(`+)(?!`).*?(?<!`)\1(?!`)/g, '');
  return plain.lastIndexOf('<!--') > plain.lastIndexOf('-->');
};

const collectHeadings = (source) => {
  const headings = [];
  const lines = source.split('\n');
  // 引用と箇条書きの入れ子。箇条書きは、中身が始まる字下げの深さを持つ
  let containers = [];
  let paragraph = [];
  let fence = null;
  let inComment = false;
  for (let n = frontMatterLines(lines); n < lines.length; n += 1) {
    if (inComment) { inComment = !lines[n].includes('-->'); continue; }
    let rest = expandTabs(lines[n]);
    let depth = 0;
    for (const c of containers) {
      if (c.quote) {
        if (!QUOTE.test(rest)) break;
        rest = expandTabs(rest.replace(QUOTE, ''));
      } else if (rest.trim() !== '') {
        if (indentOf(rest) < c.offset) break;
        rest = rest.slice(c.offset);
      }
      depth += 1;
    }
    if (fence) {
      // コードブロックは、始まりと同じ記号が同じ数以上並ぶ行か、入っている引用か箇条書きの終わりで終わる
      if (depth >= fence.depth) {
        const mark = rest.trim();
        if (indentOf(rest) < 4 && mark.length >= fence.size && mark === fence.char.repeat(mark.length)) fence = null;
        continue;
      }
      fence = null;
    }
    const sameBlock = depth === containers.length;
    const underline = rest.match(UNDERLINE);
    if (sameBlock && underline && paragraph.length > 0 && !paragraph.some((l) => TABLE_LINE.test(l.text)) && !paragraph.every((l) => DEFINITION.test(l.text))) {
      headings.push({ line: paragraph[0].line, level: underline[1][0] === '=' ? 1 : 2, text: paragraph.map((l) => l.text).join(' ') });
      paragraph = [];
      continue;
    }
    const opened = [];
    while (rest.trim() !== '' && indentOf(rest) < 4) {
      if (QUOTE.test(rest)) {
        opened.push({ quote: true });
        rest = expandTabs(rest.replace(QUOTE, ''));
        continue;
      }
      const item = RULE.test(rest) ? null : rest.match(LIST_MARK);
      const body = item ? rest.slice(item[0].length) : '';
      // 段落のすぐ下では、中身のない項目と、1 以外から始まる番号は、段落の続きの文になる
      if (!item || (sameBlock && opened.length === 0 && paragraph.length > 0 && (body === '' || /\d/.test(item[1]) && Number.parseInt(item[1], 10) !== 1))) break;
      const gap = expandTabs(item[2]).length;
      // 記号の後ろの空白が 5 つ以上のときは、1 つだけが区切りで、残りは中身の字下げになる
      const used = body === '' || gap > 4 ? 1 : gap;
      opened.push({ quote: false, offset: item[1].length + used });
      rest = body === '' ? '' : ' '.repeat(gap - used) + body;
    }
    const isCode = indentOf(rest) >= 4;
    const sharp = rest.match(SHARP);
    const mark = rest.match(FENCE);
    const isText = rest.trim() !== '' && !(sharp || mark || RULE.test(rest));
    // 引用か箇条書きの記号を省いた行も、前の段落の続きになる
    const continues = opened.length === 0 && paragraph.length > 0 && isText;
    if (!continues) {
      if (!sameBlock || opened.length > 0) paragraph = [];
      containers = [...containers.slice(0, depth), ...opened];
    }
    if (isCode && paragraph.length === 0) continue;
    if (!isText) paragraph = [];
    if (sharp) {
      // 見出しの終わりに飾りとして並べた # は、見出しの文に入らないので除く
      headings.push({ line: n + 1, level: sharp[1].length, text: rest.slice(sharp[0].length).replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim() });
    } else if (mark) {
      const run = mark[1] ?? mark[2];
      fence = { char: run[0], size: run.length, depth: containers.length };
    } else if (isText) {
      inComment = opensComment(rest);
      // コメントで始まる行は画面に出ないので、下線の見出しの文に入れない
      if (/^ {0,3}<!--/.test(rest)) paragraph = [];
      else paragraph.push({ line: n + 1, text: rest.trim() });
    }
  }
  return headings;
};

// 見出しの文字がチャットで飾りやリンクに変わらないように、中の ` より多い数の ` で囲む
const asCode = (text) => {
  if (text === '') return '(文字のない見出し)';
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const mark = '`'.repeat(longest + 1);
  return longest > 0 ? `${mark} ${text} ${mark}` : `${mark}${text}${mark}`;
};

const args = process.argv.slice(2);
if (args.length !== 1 || args[0].trim() === '') {
  console.error(`理由: 引数が、調べる場所のパス 1 つでない。\nユーザーが次にすること: ${ASK_AGAIN}`); process.exit(1);
}
const place = path.normalize(args[0]);
const placeStat = fs.existsSync(place) ? readOrEnd(() => fs.statSync(place), place) : null;
if (!placeStat) {
  console.error(`理由: 調べる場所 ${args[0]} がない。\nユーザーが次にすること: ${ASK_AGAIN}`); process.exit(1);
}
if (!placeStat.isDirectory() && !isDocument(place)) {
  console.error(`理由: 調べる場所 ${args[0]} は、拡張子が .md か .markdown の文書でない。\nユーザーが次にすること: ${ASK_AGAIN}`); process.exit(1);
}
// PC の言語の設定で並びが変わらないように、文字の番号の順で比べる
const files = placeStat.isDirectory() ? collectDocuments(place).map(slash).sort((a, b) => (a < b ? -1 : 1)) : [slash(place)];
if (files.length === 0) {
  console.error(`理由: 調べる場所 ${args[0]} に、拡張子が .md か .markdown の文書がない。\nユーザーが次にすること: ${ASK_AGAIN}`); process.exit(1);
}

let count = 0;
const skips = [];
for (const file of files) {
  // 先頭の BOM と改行の形の違いで行の番号と見出しがずれないように、そろえてから読む
  const headings = collectHeadings(readOrEnd(() => fs.readFileSync(file, 'utf8'), file).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
  count += headings.length;
  headings.forEach((h, n) => {
    const before = headings[n - 1];
    if (before && h.level - before.level >= 2) skips.push({ file, before, ...h });
  });
}
const out = ['**見出しの階層の飛びの一覧**', `- 調べた文書: ${files.length} 件`, `- 調べた見出し: ${count} 件`, `- 見出しの階層の飛び: ${skips.length} 件`];
if (skips.length === 0) out.push('', '見出しの階層の飛びはありません。');
skips.forEach((s, n) => out.push(
  '',
  `**${n + 1}. ${s.file} の ${s.line} 行目**`,
  `- 見出し: ${asCode(s.text)}`,
  `- 前の見出し: ${asCode(s.before.text)}(${s.before.line} 行目)`,
  `- 飛んだレベル: レベル ${s.before.level} の次がレベル ${s.level}`,
  `- 抜けているレベル: ${Array.from({ length: s.level - s.before.level - 1 }, (_, k) => s.before.level + k + 1).join('、')}`,
));
process.stdout.write(`${out.join('\n')}\n`);
