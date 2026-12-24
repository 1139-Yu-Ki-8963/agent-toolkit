#!/usr/bin/env node
// 目的: このスキルの scripts/textlint-hook.js が読み込む部品。HTML から、画面に見える文を、HTML と同じ行の数で取り出す(textlint の指摘の行の番号が、HTML の行の番号と合う)
// 引数: なし(関数 htmlText が HTML の文字列を受け取り、見える文の文字列を返す)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(ほかのスクリプトが読み込む部品)
"use strict";

const JAPANESE = /[぀-ヿ㐀-鿿！-｠]/;
const SHOWN_ATTRIBUTES = ["alt", "title", "aria-label", "placeholder"];

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, name) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    const v = ENTITIES[name.toLowerCase()];
    return v === undefined ? all : v;
  });
}

// 文字列の中の改行だけを残す
function newlinesOf(text) {
  return text.replace(/[^\n]/g, "");
}

// 文 text を、改行の数を変えずに置く。改行を持つ文は、行ごとに置く
function keep(text) {
  return decode(text);
}

// script の中の文字列(' と " と `)のうち、日本語の字を持つものの中身だけを残す。コメントと、そのほかのコードは改行だけを残す
function scriptText(code) {
  let out = "";
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === "/" && code[i + 1] === "/") {
      const end = code.indexOf("\n", i);
      i = end < 0 ? code.length : end;
      continue;
    }
    if (c === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      const stop = end < 0 ? code.length : end + 2;
      out += newlinesOf(code.slice(i, stop));
      i = stop;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      while (j < code.length && code[j] !== c) {
        if (code[j] === "\\") j++;
        else if (c !== "`" && code[j] === "\n") break;
        j++;
      }
      let body = code.slice(i + 1, j);
      // テンプレートの ${...} は、文でないので、改行だけを残す
      if (c === "`") body = body.replace(/\$\{[^}]*\}/g, (m) => " " + newlinesOf(m));
      out += JAPANESE.test(body) ? " " + body.replace(/\\n/g, " ") + " " : newlinesOf(body);
      i = j + 1;
      continue;
    }
    out += c === "\n" ? "\n" : "";
    i++;
  }
  return out;
}

// タグの中の、画面に見える属性(alt、title、aria-label、placeholder)の値だけを残す
function tagText(tag) {
  const values = [];
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = pattern.exec(tag)) !== null) {
    if (SHOWN_ATTRIBUTES.includes(m[1].toLowerCase())) values.push(m[3] !== undefined ? m[3] : m[4]);
  }
  const shown = values.map((v) => " " + decode(v).replace(/\n/g, " ") + " ").join("");
  return shown + newlinesOf(tag);
}

// HTML の全文から、見える文を取り出す。返す文は、HTML と同じ行の数を持つ
function htmlText(html) {
  let out = "";
  let i = 0;
  while (i < html.length) {
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      const stop = end < 0 ? html.length : end + 3;
      out += newlinesOf(html.slice(i, stop));
      i = stop;
      continue;
    }
    if (html[i] === "<") {
      const close = html.indexOf(">", i);
      if (close < 0) {
        out += keep(html.slice(i));
        break;
      }
      const tag = html.slice(i, close + 1);
      out += tagText(tag);
      i = close + 1;
      const name = (tag.match(/^<\s*([a-zA-Z]+)/) || [])[1];
      if (name && /^(script|style)$/i.test(name)) {
        const endPattern = new RegExp("</\\s*" + name + "\\s*>", "i");
        const rest = html.slice(i);
        const m = rest.match(endPattern);
        const body = m ? rest.slice(0, m.index) : rest;
        out += name.toLowerCase() === "script" ? scriptText(body) : newlinesOf(body);
        i += body.length;
      }
      continue;
    }
    const next = html.indexOf("<", i);
    const stop = next < 0 ? html.length : next;
    out += keep(html.slice(i, stop));
    i = stop;
  }
  // 行の頭の空白を除く(字下げで、文の意味が変わらないようにする)
  return out
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .join("\n");
}

module.exports = { htmlText };
