#!/usr/bin/env node
// 目的: 業務の資料(ファイルかフォルダ)の見出しの目次を作り、全文を読まずに、業務の流れの見出しだけを選べるようにする。
// 引数: "<業務の資料のパス>"... [--out "<目次を書くファイルのパス>"](ファイルかフォルダ。フォルダは下の .md と .txt を、パスの順にすべて数える)
// 読むもの: 引数のファイルと、フォルダの下の .md と .txt のファイル
// 書くもの: --out があるときは、同じ目次をそのファイルにも書く。標準出力に、ファイルごとの「# <パス>\t<行の数>」の行と、見出しごとの「<開始行>-<終了行>\t<深さ>\t<見出しの名前>\t<流れの語を持つか>」の行を出す)
// 終了コード: 0 は目次を出した。1 は読めないパスがあるか、読むファイルが 0 件。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const FLOW_WORDS = ['流れ', 'フロー', '業務', '手順', '遷移', 'シーケンス', 'ユースケース', '状態', '移り変わり', '承認', '取消', '取り消し'];
const paths = process.argv.slice(2);
let outFile = null;
const oi = paths.indexOf('--out');
if (oi >= 0) { outFile = paths[oi + 1]; paths.splice(oi, 2); }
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

const out = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text === '' ? [] : text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '' && text.endsWith('\n')) lines.pop();
  out.push(`# ${file}\t${lines.length}`);
  const heads = [];
  let fence = '';
  lines.forEach((l, i) => {
    // コードブロックの中の「#」の行は、見出しでないので数えない
    if (/^(`{3,}|~{3,})/.test(l)) { const f = l.match(/^(`{3,}|~{3,})/)[1][0]; fence = fence === f ? '' : (fence || f); return; }
    if (fence) return;
    // 見出しは、行頭の 1〜6 個の「#」と空白に続く名前とする
    const m = l.match(/^(#{1,6})\s+(.*?)\s*$/);
    if (m) heads.push({ line: i + 1, depth: m[1].length, name: m[2] });
  });
  heads.forEach((h, i) => {
    let end = lines.length;
    for (let j = i + 1; j < heads.length; j++) { end = heads[j].line - 1; break; }
    // 見出しの本文の終わりは、次の見出しの前の空行を除いた行とする
    while (end > h.line && lines[end - 1].trim() === '') end--;
    out.push(`${h.line}-${end}\t${h.depth}\t${h.name}\t${FLOW_WORDS.some((w) => h.name.includes(w)) ? '流れの語あり' : ''}`);
  });
}
console.log(out.join('\n'));
if (outFile) fs.writeFileSync(outFile, out.join('\n') + '\n');
