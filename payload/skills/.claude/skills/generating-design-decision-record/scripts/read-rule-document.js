#!/usr/bin/env node
// 目的: ルールの文書のファイルか、ウェブのページの URL(http:// か https:// で始まる場所。ページの HTML を、ファイルに保存せずにデータとして読む)を読み、題名と版(読んだファイルのバイトを渡した順につないだ sha256。URL のときはページの本文の sha256)と本文を出し、front matter とコードの塊を除いた本文の行のうち、強さの語を持つ行を重さとともに並べて、一時フォルダの rule-<番号>.json に書く。URL でないときは、出典の書き方の source も書く。題名は、読んだファイルが 1 つのときは、front matter の name の値、HTML の <title> か最初の <h1> の文、最初の # の見出しの文の順に先にあるものとし、どれもないときとフォルダのときは、ファイルかフォルダの名前か、URL の最後の部分とする
// 引数: "<ルールの文書のファイルかフォルダのパスか URL>" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" <ルールの文書の番号>(フォルダは、その下の全階層の .md、.markdown、.txt、.html、.htm をパスの名前の順に読む)
//   --雛形のページ "<ルールの場所>" "<一時フォルダのパス>" <ルールの文書の番号>(場所が雛形の配布元のトップの URL のとき、リソースのページを <一時フォルダのパス>/雛形のページ-<番号>.txt に書く。ほかの場所では、何も書かない)
// 読むもの: 決まり/まとめ.sql/ルールの文書の場所.sql(場所の合否と止まる文)、引数のファイルかフォルダか URL のページ、プロジェクトのフォルダから上のフォルダの .git の有無、references/ルールの文書の読み取り.schema.json(read-decisions.mjs 経由)
// 書くもの: <一時フォルダのパス>/rule-<番号>.json(title、version、texts(読んだファイルか URL ごとの file と、本文の全文 text)、sentences(強さの語を持つ行の file、line、text、weight、words)、candidates(表の見出しの行を除く本文の 1 文ごとの 番号、file、line、text、weight と、強さの語を持つ見出しの行。見出しの行は、weight が空で、見出し行が true)、URL でないときの source(プロジェクトのフォルダの下はそこからの相対パス、外で git の最上位のフォルダの下は「<その名前>/<そこからの相対パス>」、どちらでもないときは絶対パス。区切りは /))。標準出力に JSON の 1 行({"題名", "文": 候補の文の件数})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、ファイルか URL のページを読めないか、書けない
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STRONG_JA = ["必ず", "しなければならない", "してはいけない", "してはならない", "禁止", "べき"];
const WEAK_JA = ["なるべく", "望ましい", "推奨", "原則"];
// 「mustard」のような別の語の一部に当たらないように、語の区切りで比べる。文の頭の大文字にも当てる
const STRONG_EN = [/\bmust(?: not)?\b/i, /\bnever\b/i, /\bdon['’]t\b/i, /\bdo not\b/i, /\bshall(?: not)?\b/i, /\brequired\b/i];
const WEAK_EN = [/\bshould(?: not)?\b/i, /\bavoid\b/i, /\bprefer\b/i, /\brecommended\b/i];
// don't と、文の途中の do と document を当てないため、行の頭(箇条書きの記号の後ろ)の do だけを当てる。
const LEADING_DO = /^(?:[-*+]\s+|\d+\.\s+)?do\b(?!['’]?n)/i;

// **Do** を Do として照らすため、太字の記号と逆引用符を外す。
function plain(line) {
  // 強調とコードの記号を除いて、文の終わりで判定する
  return line.replace(/\*\*|__|`/g, "").trim();
}

function strengthOf(line) {
  const t = plain(line);
  const strong = [];
  const weak = [];
  for (const w of STRONG_JA) if (t.includes(w)) strong.push(w);
  for (const w of WEAK_JA) if (t.includes(w)) weak.push(w);
  for (const r of STRONG_EN) { const m = t.match(r); if (m) strong.push(m[0]); }
  for (const r of WEAK_EN) { const m = t.match(r); if (m) weak.push(m[0]); }
  const lead = t.match(LEADING_DO);
  // 行の頭の箇条書きと番号の記号を、強調した語から除く
  if (lead) strong.push(lead[0].replace(/^(?:[-*+]\s+|\d+\.\s+)/, ""));
  // 1 行に「直す」と「できれば直す」の両方の語があるときは「直す」とする決まりなので、「直す」の語を先に見る。
  if (strong.length) return { weight: "直す", words: [...strong, ...weak] };
  if (weak.length) return { weight: "できれば直す", words: weak };
  return null;
}

// YAML とコードの語を強さの語にしないため、front matter とコードの塊を除いた本文の行だけを出す。
function bodyLines(text) {
  // 改行を LF にそろえて、行の番号を環境によらず同じにする
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) i = end + 1;
  }
  let fence = false;
  for (; i < lines.length; i++) {
    // コードブロックの中の「#」の行を、見出しとして読まない
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (!fence) out.push({ line: i + 1, text: lines[i] });
  }
  return out;
}

function titleOf(text, ext) {
  // 改行を LF にそろえて、行の番号を環境によらず同じにする
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    for (const l of lines.slice(1, end > 0 ? end : 1)) {
      // front matter の name の行を、題名として取り出す
      const m = l.match(/^name:\s*(.+?)\s*$/);
      // front matter の name が文書の名前なので、前後の引用符を外して題名にする。
      if (m) return m[1].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  if (ext === ".html" || ext === ".htm") {
    // HTML の題名は、title、なければ最初の h1 から取る
    const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    // 題名の中の札を除く
    if (m) return m[1].replace(/<[^>]+>/g, "").trim() || null;
    return null;
  }
  // ## Overview のような 2 段目の見出しを題名にしないため、最初の「# 」の見出しだけを探す。
  const h1 = lines.find((l) => /^# \S/.test(l));
  return h1 ? h1.slice(2).trim() : null;
}

// 選ぶ画面の表示、規則の骨組み、引用の確かめが共に使う文の形。コードの外のタグを外し、空白をそろえ、行の頭の箇条書きの記号を除く。
function quoteText(s) {
  return String(s ?? "")
    // コードの文字の中の札を消さないように、逆引用符の組で分ける
    .split(/(`[^`]*`)/)
    // コードの文字の外の札だけを除く
    .map((p, i) => (i % 2 ? p : p.replace(/<[\/!]?[A-Za-z][^<>]*>/g, "")))
    .join("")
    // 改行と続いた空白を、1 つの空白にする
    .replace(/\s+/g, " ")
    .trim()
    // 行の頭の箇条書きと番号の記号を除く
    .replace(/^(?:[-*+]|\d+\.) /, "");
}

function gitTop(dir) {
  let d = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(d, ".git"))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

function sourceOf(projectDir, target) {
  // OS で出典の書き方を変えないため、パスの区切りを / にする。
  const posix = (p) => p.split(path.sep).join("/");
  const abs = path.resolve(target);
  const rel = path.relative(path.resolve(projectDir), abs);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) return posix(rel);
  const top = gitTop(projectDir);
  if (top) {
    const fromTop = path.relative(top, abs);
    // プロジェクトのフォルダからの相対パスと見分けるため、git の最上位のフォルダの名前を頭に付ける。
    if (fromTop && !fromTop.startsWith("..") && !path.isAbsolute(fromTop)) return `${path.basename(top)}/${posix(fromTop)}`;
  }
  return posix(abs);
}

// Markdown の表の区切りの行(| --- | :--: |)。水平線の「---」と区別するため、「|」を持つ行だけとする。
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
// 引用の中の表も外すため、行の頭の「>」を除いて見る。
const isTableRule = (t) => { const s = t.replace(/^(?:\s*>)+/, ""); return s.includes("|") && TABLE_RULE.test(s); };

// 表の見出しの行(次の行が区切りの行)の「推奨」などは列の名前で、決まりではないので、区切りの行とともに外す。
function contentLines(text) {
  const lines = bodyLines(text);
  return lines.filter((l, i) => {
    const next = lines[i + 1];
    return !(isTableRule(l.text) || (next && next.line === l.line + 1 && l.text.includes("|") && isTableRule(next.text)));
  });
}

// 強さの語を持つ文は、候補の文と同じ単位で数える。単位が違うと、決定の記録の引用で当てられない行ができる。
function sentencesOf(candidates, out) {
  for (const c of candidates) {
    // 見出しは決まりの文でないので、強さの語の行にしない。
    if (c.見出し行) continue;
    const s = strengthOf(c.text);
    if (s) out.push({ file: c.file, line: c.line, text: c.text, weight: s.weight, words: s.words });
  }
}

// Markdown の記号のほかに、日本語の文書がよく使う「・」「①」「(1)」で始まる行も、箇条書きの項目として読む
const LIST_ITEM = /^\s*(?:(?:[-*+]|\d+[.)])\s|[・•●○■□◆◇▪※①-⑳]|[(（]\d+[)）])/;
// 句点のあとに閉じ括弧や強調の記号が続く行も、文の終わりとして読む
const SENTENCE_END = /[。.!?！？]["'」』)）*_`]*$/;
// 前の行とつながない行。箇条書き、見出し、HTML のタグで始まる行と、行の頭の Do(頭でなくなると強さの語でなくなる)。
const startsBlock = (t) => LIST_ITEM.test(t) || /^\s*(?:#{1,6}\s|<\/?[A-Za-z])/.test(t) || LEADING_DO.test(plain(t));
// 次の行とつながない行。見出し、タグで終わる行と、閉じていない「<」を持つ行(つなぐと、次の行の「>」までがタグに見える)。
const endsBlock = (t) => SENTENCE_END.test(t) || /^\s*#{1,6}\s|<\/?[A-Za-z][^<>]*>\s*$|<[\/!]?[A-Za-z][^<>]*$/.test(t);

// 決まりの対象(その決まりが、どの画面のどの部分についての決まりか)の文字列を、材料から機械的に決める。表の行と箇条書きの項目は「<章の見出し>: <章の最初の文> / <直前の文>」とする(章の最初の文と直前の文が同じときは 1 回だけ書き、章の最初の文がないときは「<章の見出し>: <直前の文>」とし、直前の文がないときは空にする)。そのほかの文は、章の見出しだけにする。見出しの行は、決まりの文でないので空にする。
function targetOf(c, first) {
  if (c.見出し行) return "";
  const chapter = c.章の見出し ?? "";
  const lead = c.表 ? c.表の前の文 : "箇条書きの前の文" in c ? c.箇条書きの前の文 : undefined;
  if (lead === undefined) return chapter;
  if (!lead) return "";
  const sentences = first && first !== lead ? `${first} / ${lead}` : lead;
  return chapter ? `${chapter}: ${sentences}` : sentences;
}

// 決まりが黙って落ちないように、本文の 1 文ずつと、強さの語を持つ見出し(見出し行の記号を持つ)を、番号を持つ候補にする。step 4-1 は、すべての候補を振り分けの表で分ける。
// 途中で改行した文は、空行、箇条書き、見出し、表、HTML の段落の切れ目か、文の終わりの記号まで、つないでから「。」で分ける。
// 候補は、節を決めるために上の見出し(近い順。文書の題名の 1 段目は除く)と、表の行かの別を持つ。表の行は、欄をまとめて 1 つの候補にする。
function candidatesOf(file, text, out) {
  // URL と、名前が .html か .htm で終わるファイルを、HTML として読む
  const html = /^https?:\/\/|\.html?$/i.test(file);
  // 行の番号がずれないように、改行だけを残して消す
  const blank = (m) => m.replace(/[^\n]/g, "");
  // HTML は、行の番号を保って、script と style の中身とタグを除く。見出しは、段と文を区切りの文字にして残す。
  const src = html
    ? text
        // 画面に出ない script、style、head、注記を除く
        .replace(/<(script|style|head)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, blank)
        // 見出しを、段の数と見出しの文を持つ 1 行に替え、あとの行で見出しとして読めるようにする
        .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, level, inner) => `\u0001${level}\u0002${inner.replace(/<[^<>]*>/g, " ").replace(/\s+/g, " ").trim()}\u0001${blank(m)}`)
        // 画像の説明の文は、引用の確かめと同じく、alt の文にする。
        .replace(/<img\b[^<>]*?\balt\s*=\s*(["'])([\s\S]*?)\1[^<>]*>/gi, (m, q, alt) => alt.replace(/\n/g, " ") + blank(m))
        // 表のセルの始まりを区切りの文字に替え、表の行と分かるようにする
        .replace(/<(?:td|th)\b[^>]*>/gi, (m) => `\u0003${blank(m)}`)
        // 段落を分けるタグは、つながないための文字にする。
        .replace(/<\/?(?:p|div|li|ul|ol|br|hr|tr|table|section|article|header|footer|nav|main|aside|blockquote|pre|dl|dt|dd|details|summary|figure|figcaption|button|label|option|select|form|caption|fieldset|legend)\b[^<>]*>/gi, (m) => `\u0004${blank(m)}`)
        // 残りの札を除き、文字だけにする
        .replace(/<[^<>]*>/g, blank)
    : text;
  let headings = [];
  const heading = (level, title) => { headings = [...headings.filter((h) => h.level < level), { level, title }]; };
  // 直前の候補の種類(none、prose、list、table)と文。表の前の文と、箇条書きの前の文を決める。表と箇条書きは、続く間、同じ前の文を持つ。
  let prev = { kind: "none", text: "" };
  // 章の最初の文。章の見出しのすぐ下の、表でも箇条書きでもない段落の最初の文。見出しの直後に表か箇条書きが来たときと、文がないときは null。見出しの直後で、まだ決まっていないときは undefined。
  let chapterFirst = null;
  let tableLead = null;
  let listLead = null;
  let tableLine = 0;
  const lines = bodyLines(src);
  const content = new Set(contentLines(src).map((l) => l.line));
  const add = (part, line, row, isHeading = false, item = false) => {
    // タグを除くと文字が残らない部分は、引用の確かめを通せないので、候補にしない。
    if (!/[\p{L}\p{N}]/u.test(quoteText(part))) return;
    const above = headings.filter((h) => h.level > 1).map((h) => h.title).reverse();
    const kind = isHeading ? "heading" : row ? "table" : item ? "list" : "prose";
    if (kind !== "heading" && chapterFirst === undefined) chapterFirst = kind === "prose" ? quoteText(part) : null;
    if (kind === "table" && prev.kind !== "table") tableLead = prev.kind === "prose" ? prev.text : null;
    if (kind === "list" && prev.kind !== "list") listLead = prev.kind === "prose" ? prev.text : null;
    const c = {
      番号: out.length + 1, file, line, text: part, weight: isHeading ? "" : strengthOf(part)?.weight ?? "", 見出し: above, 表: row, ...(isHeading && { 見出し行: true }),
      // 見出しの中の改行と続いた空白を、1 つの空白にする
      章の見出し: (headings[headings.length - 1]?.title ?? "").replace(/\s+/g, " ").trim(),
      ...(kind === "table" && { 表の前の文: tableLead }),
      ...(kind === "list" && { 箇条書きの前の文: listLead }),
    };
    out.push({ ...c, 決まりの対象: targetOf(c, chapterFirst) });
    if (kind !== "heading") prev = { kind, text: quoteText(part) };
  };
  // つなぎ途中の行。文の始まりの行の番号を出すため、行ごとの始まりの位置を持つ。
  let pending = null;
  const flush = () => {
    if (!pending) return;
    let at = 0;
    // 句点の後ろで、1 文ずつに分ける
    for (const raw of pending.text.split(/(?<=。)/)) {
      const start = at + raw.length - raw.trimStart().length;
      at += raw.length;
      if (raw.trim()) add(raw.trim(), pending.starts.filter((s) => s.at <= start).pop().line, false, false, pending.item);
    }
    pending = null;
  };
  const join = (segment, line) => {
    // 引用の行(「>」で始まる)かを見る
    const quoted = /^\s*>/.test(segment);
    // 引用の記号を除く
    const next = segment.replace(/^(?:\s*>)+/, "").trim();
    // 引用の記号を除いて、前の行が文の終わりかを見て、続きの行をつなぐ
    const continues = pending && line === pending.last + 1 && quoted === pending.quoted && !startsBlock(next) && !endsBlock(pending.text.replace(/^(?:\s*>)+\s*/, ""));
    if (!continues) {
      flush();
      pending = { text: segment.trim(), starts: [{ at: 0, line }], last: line, quoted, item: LIST_ITEM.test(next) };
      return;
    }
    // 英単語がつながらないように、半角の字どうしは空白を挟む。
    const space = /[!-~]$/.test(pending.text) && /^[!-~]/.test(next) ? " " : "";
    pending.starts.push({ at: pending.text.length + space.length, line });
    pending.text += space + next;
    pending.last = line;
  };
  for (const l of lines) {
    // 区切りの行より後ろの、「|」を持つ行が続く間は、表の行とする。
    if (isTableRule(l.text)) tableLine = l.line;
    else if (tableLine === l.line - 1 && l.text.includes("|")) tableLine = l.line;
    // 見出しの行を、段と文字の 2 つに分け、終わりの「#」を除く
    const md = !html && l.text.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/);
    const title = (level, text) => { flush(); heading(level, text); chapterFirst = undefined; prev = { kind: "none", text: "" }; if (strengthOf(text)) add(text, l.line, false, true); };
    if (md) { title(md[1].length, md[2]); continue; }
    if (!content.has(l.line)) { flush(); continue; }
    // HTML の行は、見出しの文字の前後に分け、順に読む。
    const pieces = l.text.split(/\u0001(\d)\u0002([^\u0001]*)\u0001/);
    for (let i = 0; i < pieces.length; i += 3) {
      if (i > 0) title(Number(pieces[i - 2]), pieces[i - 1]);
      // HTML のセルの区切りの文字か「|」で始まる行を、表の行とする
      const row = pieces[i].includes("\u0003") || /^\s*\|/.test(pieces[i]) || tableLine === l.line;
      // セルの区切りの文字を空白に、段落の切れ目の文字を文の区切りにする
      pieces[i].replace(/\u0003/g, " ").split("\u0004").forEach((body, at) => {
        if (at > 0) flush();
        // リンクだけの行(目次)は、決まりの文でないので候補にしない。空の行と水平線も、文の切れ目とする。
        if (!/[\p{L}\p{N}]/u.test(body) || /^\s*(?:[-*+]\s+|\d+\.\s+)?\[[^\]]*\]\([^)]*\)\s*$/.test(body)) { flush(); return; }
        if (row) { flush(); add(body.trim(), l.line, true); }
        else join(body, l.line);
      });
    }
  }
  flush();
}

function read(files, fallback) {
  const hash = crypto.createHash("sha256");
  const sentences = [];
  const texts = [];
  const candidates = [];
  for (const f of files) {
    const buf = fs.readFileSync(f);
    // 版を、ファイルのバイトを渡した順につないだ sha256 にするため、ファイルのバイトを、渡した順にそのままハッシュに追加する。
    hash.update(buf);
    texts.push({ file: f, text: buf.toString("utf8") });
    const own = [];
    candidatesOf(f, buf.toString("utf8"), own);
    for (const c of own) candidates.push({ ...c, 番号: candidates.length + 1 });
    sentencesOf(own, sentences);
  }
  let title = null;
  // フォルダのときはフォルダの名前(既定の題名)を題名にするため、ファイルが 1 つのときだけ、そのファイルから題名を決める。
  if (files.length === 1) title = titleOf(fs.readFileSync(files[0], "utf8"), path.extname(files[0]).toLowerCase());
  return { title: title || fallback, version: hash.digest("hex"), texts, sentences, candidates };
}

// URL のページは、ファイルに保存せず、取った HTML をデータとして読む。版は、ページの本文の sha256 とする。
async function readUrl(url, fallback) {
  let r;
  try {
    r = await fetch(url);
  } catch (e) {
    throw new Error(`ルールのページ ${url} を取れない(${e.message})`);
  }
  if (!r.ok) throw new Error(`ルールのページ ${url} を取れない(HTTP ${r.status})`);
  const text = await r.text();
  const sentences = [];
  const candidates = [];
  candidatesOf(url, text, candidates);
  sentencesOf(candidates, sentences);
  return { title: titleOf(text, ".html") || fallback, version: crypto.createHash("sha256").update(text).digest("hex"), texts: [{ file: url, text }], sentences, candidates };
}

// 取り出し方を決めてある Markdown、テキスト、HTML だけを読むため、拡張子で選ぶ
const READABLE = /\.(?:md|markdown|txt|html?)$/i;

class InputError extends Error {
  constructor(message, next) { super(message); this.next = next; }
}

// フォルダは、その下の全階層の読む形式のファイルを、パスの名前の順に並べる。場所を調べられないときと、読む形式のファイルがないときは止める。合否と止まる文は、決まり/まとめ.sql/ルールの文書の場所.sql が決める
function expand(paths) {
  require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
  const { judgeSync } = require("../../共通/scripts/shared/確かめる.mjs");
  const judge = (p, kind, count) => {
    const { 問題: [bad] } = judgeSync({ rules: path.join(__dirname, "決まり/まとめ.sql/ルールの文書の場所.sql"), inputs: { 道: { 値: p }, 種類: { 値: kind }, 件数: { 値: String(count) } } });
    if (bad) throw new InputError(bad.理由, bad.直し方);
  };
  const out = [];
  const walk = (dir) => {
    // どの環境でも同じ順に読むように、名前の順に並べる
    for (const d of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full);
      else if (d.isFile() && READABLE.test(d.name)) out.push(full);
    }
  };
  for (const p of paths) {
    let st = null;
    try { st = fs.statSync(p); } catch { judge(p, "", 0); }
    if (st.isDirectory()) {
      const before = out.length;
      walk(p);
      judge(p, "フォルダ", out.length - before);
    } else {
      judge(p, "ファイル", 0);
      out.push(p);
    }
  }
  return out;
}

// http:// か https:// で始まる場所を、ウェブのページの URL とする
const isUrl = (location) => /^https?:\/\//i.test(location);

// 題名がないときの名前。URL は最後の部分(ないときはホストの名前)、ファイルとフォルダはその名前とする。
function fallbackOf(location) {
  if (!isUrl(location)) return path.basename(path.resolve(location));
  const u = new URL(location);
  return u.pathname.split("/").filter(Boolean).pop() ?? u.host;
}

// 場所が雛形の一覧のトップの URL の形に合うときだけ、その行のリソースのページの字を <一時フォルダのパス>/雛形のページ-<番号>.txt に書く。読めないときは、前に書いたページを消す。見分けと合否は 決まり/まとめ.sql/decide-rule-source.sql が決める。ZIP を取らず、認証の情報を使わない
async function saveTemplatePage(location, tmp, number) {
  const file = path.join(tmp, `雛形のページ-${number}.txt`);
  fs.rmSync(file, { force: true });
  try {
    const rows = JSON.parse(fs.readFileSync(require("../../共通/scripts/スキル.js").part(path.join(__dirname, "..", "assets", "雛形の一覧.json")), "utf8")).雛形;
    const row = isUrl(location) && rows.find((r) => new RegExp(r["トップの URL の形"]).test(location));
    const r = row && await fetch(row["リソースの URL"]);
    if (r && r.ok) fs.writeFileSync(file, await r.text());
  } catch { /* ページがないことは、決まり/まとめ.sql/decide-rule-source.sql が理由にする */ }
  return 0;
}

async function main(argv) {
  if (argv[0] === "--雛形のページ") return saveTemplatePage(...argv.slice(1));
  require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
  const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
  const stop = (reason, next) => { console.error(止まる文(reason, next)); return 2; };
  // 番号の引数は、数字だけの形に限る
  if (argv.length !== 4 || argv.some((x) => !x) || !/^\d+$/.test(argv[3])) return stop("read-rule-document.js の引数が、場所、プロジェクトのフォルダ、一時フォルダ、番号の 4 つでない。", 'node "<SKILL.md があるフォルダ>/scripts/read-rule-document.js" "<ルールの文書の場所>" "<プロジェクトのフォルダ>" "<一時フォルダのパス>" <番号> の形で、もう一度実行する。');
  const [location, project, tmp, number] = argv;
  let r;
  try {
    r = isUrl(location) ? await readUrl(location, fallbackOf(location)) : { ...read(expand([location]), fallbackOf(location)), source: sourceOf(project, location) };
  } catch (e) {
    const reason = `${e.message.split("\n")[0]}。`;
    if (isUrl(location)) return stop(reason, "ページを .html のファイルに保存し、そのファイルの場所を書いて、もう一度依頼する。");
    return stop(reason, e.next ?? "ルールの文書のファイルを読めるかを確かめてから、もう一度依頼する。");
  }
  const { writeTemp } = await import("./read-decisions.mjs");
  const file = path.join(tmp, `rule-${number}.json`);
  try { writeTemp('ルールの文書の読み取り', file, r); } catch (e) { return stop(`${file} を書けない(${e.reason ?? e.message})。`, "一時フォルダに書けるかを確かめてから、もう一度実行する。"); }
  console.log(JSON.stringify({ 題名: r.title, 文: r.candidates.length }));
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
module.exports = { plain, strengthOf, bodyLines, titleOf, quoteText, read, readUrl, gitTop, sourceOf };
