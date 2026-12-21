#!/usr/bin/env node
// 目的: 業務の資料(ファイルかフォルダ)の見出しの目次を、references/目次の形.schema.json の形の JSON で作り、全文を読まずに、業務の流れの見出しだけを選べるようにする。
// 引数: "<業務の資料のパス>"... [--out "<目次を書くファイルのパス>"] [--business "<業務の指定の語を、読点でつないだ文字列>"](ファイルかフォルダ。フォルダは下の .md と .txt を、パスの順にすべて数える)
// 読むもの: 引数のファイルと、フォルダの下の .md と .txt のファイル、references/目次の形.schema.json(--out があるときだけ)
// 書くもの: --out があるときは、同じ目次の JSON をそのファイルにも書き、書いた直後に形のファイルで確かめる。標準出力に、目次の JSON(ファイルごとのパスと行の数と、見出しごとの行の範囲、深さ、名前、流れの語の有無)を出す
// 終了コード: 0 は目次を出した。1 は読めないパスがあるか、読むファイルが 0 件か、見出しが 0 件か、書いた目次が形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const FLOW_WORDS = ['流れ', 'フロー', '業務', '手順', '遷移', 'シーケンス', 'ユースケース', '状態', '移り変わり', '承認', '取消', '取り消し'];
const paths = process.argv.slice(2);
let outFile = null;
const oi = paths.indexOf('--out');
if (oi >= 0) { outFile = paths[oi + 1]; paths.splice(oi, 2); }
// 業務の指定があるときは、パスか見出しの名前に指定の語を持つ資料の見出しと、本文に指定の語が 3 回以上出る資料の見出しを、目次に残す(設計書のように、名前に業務の語を持たない資料を落とさないため)
let designated = [];
const bi = paths.indexOf('--business');
if (bi >= 0) { designated = String(paths[bi + 1] || '').split(/[、,，]/).map((x) => x.trim()).filter(Boolean); paths.splice(bi, 2); }
if (paths.length === 0 || paths.some((p) => !p) || outFile === '' || outFile === undefined) {
  console.error('理由: 引数が、node make-toc.mjs <業務の資料のパス>... の形でない\nユーザーが次にすること: 業務の資料のパスを 1 つ以上渡して、もう一度実行する');
  process.exit(2);
}

const files = [];
const walk = (p) => {
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(p).sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      walk(path.join(p, name));
    }
  // 業務の資料として読む拡張子は、.md と .txt だけとする
  } else if (/\.(md|txt)$/i.test(p)) files.push(p);
};
try {
  for (const p of paths) {
    const st = fs.statSync(p);
    if (st.isFile()) files.push(p);
    else walk(p);
  }
} catch (e) {
  console.error(`理由: ${e.path || ''} を読めない(${e.code || e.message})\nユーザーが次にすること: 業務の資料のパスと権限を確かめてから、もう一度実行する`);
  process.exit(1);
}
if (files.length === 0) {
  console.error('理由: 読むファイル(.md か .txt)が 0 件\nユーザーが次にすること: 業務の資料のパスを確かめてから、もう一度実行する');
  process.exit(1);
}

const toc = { ファイル: [] };
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text === '' ? [] : text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '' && text.endsWith('\n')) lines.pop();
  const heads = [];
  let fence = '';
  lines.forEach((l, i) => {
    // コードブロックの中の「#」の行は、見出しでないので数えない
    if (/^(`{3,}|~{3,})/.test(l)) { const f = l.match(/^(`{3,}|~{3,})/)[1][0]; fence = fence === f ? '' : (fence || f); return; }
    if (fence) return;
    // 見出しは、行頭の 1〜6 個の「#」と空白に続く、空でない名前とする(名前が空の行は、見出しにしない)
    const m = l.match(/^(#{1,6})\s+(\S.*?)\s*$/);
    if (m) heads.push({ line: i + 1, depth: m[1].length, name: m[2] });
  });
  const headings = heads.map((h, i) => {
    let end = i + 1 < heads.length ? heads[i + 1].line - 1 : lines.length;
    // 見出しの本文の終わりは、次の見出しの前の空行を除いた行とする
    while (end > h.line && lines[end - 1].trim() === '') end--;
    return { 行の範囲: `${h.line}-${end}`, 深さ: h.depth, 名前: h.name, 流れの語: FLOW_WORDS.some((w) => h.name.includes(w)) };
  });
  toc['ファイル'].push({ パス: file, 行の数: lines.length, 見出し: headings });
}
if (designated.length > 0) {
  for (const f of toc['ファイル']) {
    // 本文に指定の語が 3 回以上出る資料は、見出しの名前に指定の語がなくても、全部の見出しを残す
    const body = fs.readFileSync(f['パス'], 'utf8');
    const textHit = designated.some((d) => body.split(d).length - 1 >= 3);
    const pathHit = designated.some((d) => f['パス'].includes(d)) || textHit;
    f['見出し'] = f['見出し'].filter((h) => pathHit || designated.some((d) => h['名前'].includes(d)));
  }
  toc['ファイル'] = toc['ファイル'].filter((f) => f['見出し'].length > 0);
  if (toc['ファイル'].length === 0) {
    console.error('理由: 業務の指定「' + designated.join('、') + '」を、パスか見出しの名前に持つか、本文に 3 回以上持つ業務の資料の見出しが 0 件\nユーザーが次にすること: 業務の指定の語が、業務の資料のパスか見出しの名前にあるかを確かめてから、もう一度実行する');
    process.exit(1);
  }
}
if (toc['ファイル'].every((f) => f['見出し'].length === 0)) {
  console.error('理由: 業務の資料のどのファイルにも見出し(行頭の「#」)が 0 件で、範囲の見出しを選べない\nユーザーが次にすること: 業務の資料に見出しを付けてから、もう一度実行する');
  process.exit(1);
}
const json = JSON.stringify(toc, null, 2) + '\n';
if (outFile) {
  fs.writeFileSync(outFile, json);
  const r = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '目次の形.schema.json'), outFile);
  if (r.code !== 0) {
    console.error(`理由: 書いた目次 ${outFile} が形のファイルに合わない(${r.lines.join(' / ')})\nユーザーが次にすること: 業務の資料の中身と、Ajv の道具(.tools/)を確かめてから、もう一度実行する`);
    process.exit(1);
  }
}
process.stdout.write(json);
