#!/usr/bin/env node
// 目的: ほかのスクリプトが import して使う部品。Markdown を、コードブロックの外の「## 」の章と「### 」の見出しに区切り、表を列の名前ごとの値に読み、パスの先頭の「~」をホームのフォルダにし、中止の 2 行を標準エラーに出す
// 引数: なし(import して使う)
// 読むもの: なし(呼ぶ側が渡す文字列)
// 書くもの: なし(stop は、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出して終わる)
// 終了コード: なし(import して使う。stop は、渡された終了コードで終わる)
import os from 'node:os';
import path from 'node:path';

// 中止の理由と、ユーザーが次にすることを 2 行で出して終わる
export function stop(code, reason, next) {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`);
  process.exit(code);
}

// パスの先頭の「~」だけをホームのフォルダの絶対パスにする(SKILL.md の全体の決まり)。相対パスは、作業フォルダ(カレントのフォルダ)を起点にする
export function resolvePath(p) {
  const s = String(p ?? '').trim();
  const home = s.replace(/^~(?=\/|$)/, os.homedir());
  return path.resolve(home);
}

// コードブロックの外の行に印を付ける。コードブロックは 3 つ以上の逆引用符で始まる行で開き、開いた行の逆引用符の数以上の逆引用符だけの行で閉じる
export function markOutside(text) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let fence = 0;
  for (const line of lines) {
    const m = /^\s*(`{3,})/.exec(line);
    if (fence === 0 && m) { fence = m[1].length; out.push({ line, outside: false }); continue; }
    if (fence > 0) {
      const c = /^\s*(`{3,})\s*$/.exec(line);
      if (c && c[1].length >= fence) fence = 0;
      out.push({ line, outside: false });
      continue;
    }
    out.push({ line, outside: true });
  }
  return out;
}

// コードブロックの外の「## 」の行で章に区切る。戻り値は、見出しの文(「## 」を除く)から、章の行(見出しの行を含む)への対応
export function splitChapters(text) {
  const chapters = new Map();
  let name = null;
  for (const { line, outside } of markOutside(text)) {
    if (outside && /^## /.test(line)) { name = line.slice(3).trim(); chapters.set(name, [line]); continue; }
    if (name !== null) chapters.get(name).push(line);
  }
  return chapters;
}

// 「### 」の見出しの文で節を取り出す(コードブロックの外の見出しだけ)。節は、次の「### 」か「## 」の行の前まで
export function section(lines, heading) {
  const marked = markOutside(lines.join('\n'));
  const start = marked.findIndex((m) => m.outside && m.line.trim() === `### ${heading}`);
  if (start === -1) return null;
  const out = [];
  for (let i = start; i < marked.length; i++) {
    if (i > start && marked[i].outside && /^#{2,3} /.test(marked[i].line)) break;
    out.push(marked[i].line);
  }
  return out;
}

// 表のセルを、前に「\」のない「|」で区切り、区切ったあとに「\|」を「|」に戻す
export function cells(line) {
  return line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
}

// 行の並びの中の最初の表を読む。戻り値は、列の名前の配列と、行ごとの {列の名前: 値} の配列。表がないときは null
export function firstTable(lines) {
  const marked = markOutside(lines.join('\n'));
  const i = marked.findIndex((m, k) => m.outside && /^\s*\|/.test(m.line) && marked[k + 1] && /^\s*\|[\s|:-]+\|\s*$/.test(marked[k + 1].line));
  if (i === -1) return null;
  const head = cells(marked[i].line);
  const rows = [];
  for (let k = i + 2; k < marked.length && marked[k].outside && /^\s*\|/.test(marked[k].line); k++) {
    const c = cells(marked[k].line);
    rows.push(Object.fromEntries(head.map((h, n) => [h, c[n] ?? ''])));
  }
  return { head, rows };
}

// セルの全体が 1 つのコード(`x` か `` x ``)のときは、中の文にする
export function unwrapCode(cell) {
  const s = String(cell ?? '').trim();
  const m = /^(`+)(.*)\1$/s.exec(s);
  if (!m || m[2].includes(m[1])) return s;
  return m[1].length > 1 ? m[2].replace(/^ (.*) $/s, '$1') : m[2];
}

// 「- <名前>: <値>」の行の値を返す。ないときは null
export function listValue(lines, name) {
  for (const { line, outside } of markOutside(lines.join('\n'))) {
    if (!outside) continue;
    const m = new RegExp(`^- ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(.*)$`).exec(line.trim());
    if (m) return m[1].trim();
  }
  return null;
}
