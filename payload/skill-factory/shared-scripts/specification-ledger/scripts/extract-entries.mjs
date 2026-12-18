#!/usr/bin/env node
// 目的: 文書の読み方の設定に従い、工程ごとの文書を読み、記載(表の 1 行、箇条書きの 1 項目、1 段落、コードの囲み 1 つ)に切り、記載ごとにキーと中身の指紋を付けて、記載の一覧を JSON で書く。文字のファイル(.md .markdown .txt)以外は、読めなかった資料に入れる
// 引数: "<文書の読み方の設定.json>" "<書く先の JSON のパス>"
// 読むもの: 設定の JSON と、設定の「文書」が指すファイルとフォルダ(設定の「基準のフォルダ」からの相対パス)。設定の工程ごとの「仕様でない章の見出し」(見出しの配列。配列でないとき、つまり「決まらない」か欄がないときは、1 件も除かない)
// 書くもの: 引数の「書く先の JSON のパス」(記載、読めなかった資料、番号の重複)。記載には、見出しの道筋のどれかの見出しが「仕様でない章の見出し」と同じ文のとき、欄「仕様でない」を true にする
// 終了コード: 0 は書いた。1 は文書がない。2 は引数の誤りか、設定を読めない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FP_VERSION = 'contentHash/v1';
export const LAYERS = ['要件', '基本設計', '詳細設計'];
const TEXT_EXT = new Set(['.md', '.markdown', '.txt']);

// 空白(全角空白を含む)の連続を 1 つの半角空白にし、前後を除いた文から、32 字の指紋を作る
export function contentFingerprint(text) {
  // 空白の数や全角空白の違いで指紋が変わらないよう、空白の連続を 1 つにそろえる
  const t = String(text).replace(/\s+/g, ' ').trim();
  return `${FP_VERSION}:${crypto.createHash('sha256').update(t).digest('hex').slice(0, 32)}`;
}

// 識別と短いキーに使う、先頭 n 桁のハッシュ
const sha = (s, n) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);

// 1 つのファイルの行を、記載に切る。見出しと空行と区切り線は記載にしない
export function splitEntries(content) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  if (lines[0] && lines[0].trim() === '---') {
    // 先頭の設定の囲み(--- から ---)は記載にしない
    // 先頭の行以外にある最初の --- の行が、囲みの終わり
    const end = lines.findIndex((l, k) => k > 0 && l.trim() === '---');
    if (end > 0) i = end + 1;
  }
  const stack = [];
  let cur = null;
  const headingPath = () => stack.filter(Boolean).join(' > ') || '(見出しなし)';
  const flush = () => {
    // 行の継ぎ目の空白が重ならないよう、空白とタブの連続を 1 つにする
    if (cur) out.push({ 行: cur.line, 見出しの道筋: cur.heading, 中身: cur.parts.join(cur.joiner).replace(/[ \t]+/g, ' ').trim() });
    cur = null;
  };
  // 表の区切り行(| --- | --- | の形)を見分ける
  const isSep = (l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l) && l.includes('-');
  for (; i < lines.length; i++) {
    const l = lines[i];
    // コードの囲み(``` か ~~~)の中の行は、見出しや表として切らず、囲み全体を 1 件の記載にする
    const fence = l.match(/^\s*(```+|~~~+)/);
    if (fence) {
      flush();
      const start = i;
      const mark = fence[1];
      const body = [l];
      for (i++; i < lines.length; i++) {
        body.push(lines[i]);
        if (lines[i].trim().startsWith(mark)) break;
      }
      out.push({ 行: start + 1, 見出しの道筋: headingPath(), 中身: body.join('\n').trim() });
      continue;
    }
    // 見出し行(# の数が深さ)。末尾の # は見出しの文に含めない
    const h = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      flush();
      stack.length = h[1].length - 1;
      stack[h[1].length - 1] = h[2];
      continue;
    }
    if (l.trim() === '') { flush(); continue; }
    // 区切り線(---、***、___)は記載にしない。箇条書きの「- 文」は除く
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l) && !/^\s*[-*+]\s+\S/.test(l)) { flush(); continue; }
    if (/^\s*\|/.test(l)) {
      flush();
      // 見出し行(次の行が区切り行の行)と区切り行は記載にしない
      if (isSep(l) || (lines[i + 1] !== undefined && isSep(lines[i + 1]))) continue;
      // 外側の縦線を除いて、セルを ' | ' でつなぎ、表の 1 行を 1 件の記載にする
      const cells = l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      out.push({ 行: i + 1, 見出しの道筋: headingPath(), 中身: cells.join(' | ') });
      continue;
    }
    // 箇条書き(- * + と、数字の後ろの . か ) )の行
    const b = l.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (b) {
      flush();
      cur = { line: i + 1, heading: headingPath(), parts: [b[2].trim()], joiner: ' ', kind: 'bullet' };
      continue;
    }
    // 字下げした続きの行は、直前の箇条書きの項目の続きとして 1 件にまとめる
    if (cur && cur.kind === 'bullet' && /^\s+\S/.test(l)) { cur.parts.push(l.trim()); continue; }
    if (cur && cur.kind === 'para') { cur.parts.push(l.trim()); continue; }
    flush();
    cur = { line: i + 1, heading: headingPath(), parts: [l.trim()], joiner: ' ', kind: 'para' };
  }
  flush();
  return out.filter((e) => e.中身 !== '');
}

function walk(abs, rel, files, unread) {
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const n of fs.readdirSync(abs).sort()) {
      if (n.startsWith('.')) continue;
      walk(path.join(abs, n), `${rel}/${n}`, files, unread);
    }
  } else if (TEXT_EXT.has(path.extname(abs).toLowerCase())) {
    files.push([abs, rel]);
  } else {
    unread.push({ パス: rel, 理由: '文字のファイル(.md .markdown .txt)ではないので読めない' });
  }
}

// 見出しの道筋(「 > 」でつないだ文)を、見出しの配列にする。見出しがないときの印の文は、見出しにしない
export const headingNames = (p) => (p === '(見出しなし)' ? [] : p.split(' > '));

// 設定の 1 工程の文書を読み、記載の一覧にする。番号の書き方は、先頭の強調記号と空白を除いた記載の文に当てる
export function extractEntries(config) {
  const base = path.resolve(config.基準のフォルダ);
  const 記載 = [];
  const 読めなかった資料 = [];
  const 番号の重複 = [];
  const used = new Set();
  for (const layer of config.工程) {
    const files = [];
    for (const d of layer.文書) {
      // Windows の区切りを / にそろえ、末尾の / を除く
      const rel = d.replace(/\\/g, '/').replace(/\/$/, '');
      const abs = path.resolve(base, rel);
      if (!fs.existsSync(abs)) throw Object.assign(new Error(`${layer.名前}の文書 ${rel} がない`), { code: 1 });
      walk(abs, rel, files, 読めなかった資料);
    }
    // 実行する PC の並びに依らず同じ順になるよう、コードの順で並べる
    files.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
    const re = layer.番号の書き方 === 'なし' ? null : new RegExp(layer.番号の書き方);
    const nonSpec = new Set(Array.isArray(layer.仕様でない章の見出し) ? layer.仕様でない章の見出し : []);
    const seenNumbers = new Set();
    for (const [abs, rel] of files) {
      for (const e of splitEntries(fs.readFileSync(abs, 'utf8'))) {
        const fp = contentFingerprint(e.中身);
        // 先頭の強調記号と空白を除いた文に、番号の書き方を当てる
        const m = re ? e.中身.replace(/^[*_`\s]+/, '').match(re) : null;
        const number = m && m[1] ? m[1] : null;
        let key = number ?? `K-${sha(`${rel}\n${e.見出しの道筋}\n${fp}`, 12)}`;
        if (number && seenNumbers.has(number)) 番号の重複.push({ 番号: number, 文書: rel, 行: e.行 });
        if (number) seenNumbers.add(number);
        let n = 2;
        const base0 = key;
        while (used.has(key)) key = `${base0}#${n++}`;
        used.add(key);
        記載.push({ キー: key, 識別: sha(`記載\n${key}`, 16), 番号: '', 文書の番号: number, 工程: layer.名前, 文書: rel, 行: e.行, 見出しの道筋: e.見出しの道筋, 中身: e.中身, 中身の指紋: fp, 仕様でない: headingNames(e.見出しの道筋).some((h) => nonSpec.has(h)) });
      }
    }
  }
  // 人が読む通し番号(E001 から)は、出した順に付ける
  記載.forEach((e, i) => { e.番号 = `E${String(i + 1).padStart(3, '0')}`; });
  return { 記載, 読めなかった資料, 番号の重複 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cfgPath, outPath] = process.argv.slice(2);
  if (process.argv.length !== 4) {
    console.error('理由: 引数が足りない。ユーザーが次にすること: node scripts/extract-entries.mjs "<文書の読み方の設定.json>" "<書く先の JSON のパス>" の形で実行する');
    process.exit(2);
  }
  let config;
  try { config = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch (e) {
    console.error(`理由: 文書の読み方の設定 ${cfgPath} を読めない(${e.message})。ユーザーが次にすること: パスと JSON の書き方を確かめる`);
    process.exit(2);
  }
  try {
    fs.writeFileSync(outPath, JSON.stringify(extractEntries(config), null, 2) + '\n');
  } catch (e) {
    console.error(`理由: ${e.message}。ユーザーが次にすること: 設定の「文書」のパスと基準のフォルダを確かめる`);
    process.exit(e.code === 1 ? 1 : 2);
  }
}
