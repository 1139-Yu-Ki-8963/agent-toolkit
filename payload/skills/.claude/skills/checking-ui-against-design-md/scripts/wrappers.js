#!/usr/bin/env node
// 目的: 直す前と直した後の画面のファイルの中身を比べ、同じ class の囲み(div、section、article)が入れ子になる直しを見つける部品。nestedWrappers(before, after)は、同じ class の囲みの中にある囲みの数を class ごとに数え、before より after で増えた class の配列を返す。addedClasses(before, after)は、囲みが持つ数が before より after で増えた class の配列を返す。onlyWrappers(before, after)は、囲みのタグと class のほかを変えないとき true を返す(class を除いた属性を残し、空白を除いて比べる)。囲みの数え方は次のとおり。大文字と小文字を区別せず、閉じタグと自分で閉じるタグも扱う。class は HTML の class と JSX の className から読み、引用符のない値も読む。属性の値の引用符の中と { } の中の > で、タグを打ち切らない。HTML のコメントと JSX の {/* */} の中のタグは数えない。余白の class(mt-10 のような ^[mp][trblxy]?-\d+$ に当たるもの)は数えない
// 引数: なし(require して使う部品。直接実行しても何もしない)
// 読むもの: なし(呼び出し元が渡した 2 つの文字列だけ)
// 書くもの: なし
// 終了コード: 0(直接実行したとき)
"use strict";

const WRAPPERS = new Set(["div", "section", "article"]);
// 余白の class(mt-2 など)は、囲みの役割を表さないので、比べるときに除くため
const SPACING = /^[mp][trblxy]?-\d+$/;

// 文字列 src の、位置 i から始まる引用符か { } の値の終わりの次の位置を返す。
function skipBraces(src, i) {
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); if (e < 0) return src.length; i = e + 1; }
    else if (c === "/" && src[i + 1] === "/") { const e = src.indexOf("\n", i + 2); if (e < 0) return src.length; i = e; }
    else if (c === '"' || c === "'" || c === "`") {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
    } else if (c === "/" && /[{(,=:[!&|?;]\s*$/.test(src.slice(Math.max(0, i - 40), i))) { // 前が演算子か括弧の「/」だけを、割り算でなく正規表現の始まりと読むため
      // 正規表現の中の < や引用符を、タグや文字列の始まりと読まないように、終わりまで飛ばす。[ ] の中の / は、終わりの / でないので、分けて読む
      const m = /^\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\//.exec(src.slice(i, i + 2000));
      if (m) i += m[0].length - 1;
    } else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i + 1;
  }
  return src.length;
}

// class の値の文字列を、余白の class と重なりを除いた class の配列にする。
function classList(value) {
  if (value == null) return [];
  // 空白と改行の並びで区切られた class を、1 つずつに分けるため
  return [...new Set(value.split(/\s+/).filter((t) => t && !SPACING.test(t)))];
}

// 属性の値の記述(引用符つき、{ } つき、引用符なし)から class の文字列を取り出す。取り出せなければ null。
function classValue(raw) {
  if (raw == null) return null;
  // 引用符で囲んだ値の、引用符の中だけを取り出すため
  let m = /^(["'])([\s\S]*)\1$/.exec(raw);
  if (m) return m[2];
  // {"…"} の形の、式の中が文字列 1 つだけの値を取り出すため
  m = /^\{\s*(["'`])((?:(?!\1)[\s\S])*)\1\s*\}$/.exec(raw);
  if (m) return m[2];
  if (raw[0] === "{") return null;
  return raw;
}

// 画面のファイルの中身 src を、囲みのタグの並びに分ける。各要素は { start, end, tag, closing, selfClosing, classes, attrs }(attrs は class 以外の属性の記述の配列)。
function scan(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    if (src.startsWith("<!--", i)) { const e = src.indexOf("-->", i + 4); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith("{/*", i)) { const e = src.indexOf("*/", i + 3); if (e < 0) break; const c = src.indexOf("}", e + 2); i = c < 0 ? src.length : c + 1; continue; }
    if (src[i] !== "<") { i++; continue; }
    // 「<」の位置から、閉じのタグかと、タグの名前を読むため
    const m = /^<(\/?)([A-Za-z][A-Za-z0-9:-]*)/.exec(src.slice(i, i + 80));
    if (!m) { i++; continue; }
    const start = i;
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    // 空白のない比較(i<n)を、タグの始まりと取り違えないため、直前が名前か閉じ括弧の < を外す
    if (!WRAPPERS.has(tag) && i > 0 && /[\w$)\]]/.test(src[i - 1])) { i++; continue; }
    let j = i + m[0].length;
    const attrs = [];
    let cls = null;
    let selfClosing = false;
    let ended = false;
    while (j < src.length) {
      // 属性の前の空白を飛ばすため
      while (j < src.length && /\s/.test(src[j])) j++;
      if (src[j] === ">") { j++; ended = true; break; }
      if (src[j] === "/" && src[j + 1] === ">") { selfClosing = true; j += 2; ended = true; break; }
      if (src[j] === "{") { const s = j; j = skipBraces(src, j); attrs.push(src.slice(s, j)); continue; }
      const s = j;
      // 空白、「=」、タグの終わりの前までを、属性の名前とするため
      while (j < src.length && !/[\s=>]/.test(src[j]) && !(src[j] === "/" && src[j + 1] === ">")) j++;
      const name = src.slice(s, j);
      let raw = null;
      if (src[j] === "=") {
        j++;
        const v = j;
        if (src[j] === '"' || src[j] === "'") { const e = src.indexOf(src[j], j + 1); j = e < 0 ? src.length : e + 1; }
        else if (src[j] === "{") j = skipBraces(src, j);
        else while (j < src.length && !/[\s>]/.test(src[j]) && !(src[j] === "/" && src[j + 1] === ">")) j++; // 引用符のない値は、空白かタグの終わりの前までとするため
        raw = src.slice(v, j);
      }
      if (name === "") { j++; continue; }
      // HTML の class と JSX の className を、同じに扱うため
      if (/^(class|classname)$/i.test(name)) cls = classValue(raw);
      else attrs.push(raw == null ? name : `${name}=${raw}`);
    }
    if (!ended) break;
    i = j;
    if (!WRAPPERS.has(tag)) continue;
    out.push({ start, end: j, tag, closing, selfClosing, classes: classList(cls), attrs });
  }
  return out;
}

// 囲みの数: class ごとの { total: その class を持つ囲みの数, nested: 同じ class の囲みの中にある囲みの数 }。
function count(src) {
  const stats = new Map();
  const stack = [];
  const get = (k) => { if (!stats.has(k)) stats.set(k, { total: 0, nested: 0 }); return stats.get(k); };
  for (const t of scan(src)) {
    if (t.closing) {
      for (let n = stack.length - 1; n >= 0; n--) if (stack[n].tag === t.tag) { stack.length = n; break; }
      continue;
    }
    for (const c of t.classes) {
      const s = get(c);
      s.total++;
      if (stack.some((e) => e.classes.includes(c))) s.nested++;
    }
    if (!t.selfClosing) stack.push({ tag: t.tag, classes: t.classes });
  }
  return stats;
}

// 改行の書き方の違いを、中身の違いとして数えないため
const norm = (s) => String(s).replace(/\r\n?/g, "\n");

function increased(before, after, field) {
  const b = count(norm(before));
  const a = count(norm(after));
  const out = [];
  for (const [k, v] of a) if (v[field] > (b.has(k) ? b.get(k)[field] : 0)) out.push(k);
  return out;
}

function nestedWrappers(before, after) { return increased(before, after, "nested"); }
function addedClasses(before, after) { return increased(before, after, "total"); }

// 囲みのタグを、class を除いた属性だけにして、空白を除いた文字列にする。
function stripped(src) {
  const text = norm(src);
  let out = "";
  let pos = 0;
  for (const t of scan(text)) {
    out += text.slice(pos, t.start);
    if (!t.closing) out += t.attrs.join("");
    pos = t.end;
  }
  // 囲みを足したときの字下げと改行の違いを、中身の違いとしないため
  return (out + text.slice(pos)).replace(/\s+/g, "");
}

function onlyWrappers(before, after) { return stripped(before) === stripped(after); }

module.exports = { nestedWrappers, addedClasses, onlyWrappers };
