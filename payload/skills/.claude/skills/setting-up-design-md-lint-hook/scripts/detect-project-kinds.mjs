#!/usr/bin/env node
// 目的: 対象プロジェクトの拡張子と package.json から、画面のファイルの種類(css、scss、html、jsx-tsx)の件数と、Tailwind の版と entry の CSS と、すでに入っているパッケージの版を決める
// 引数: "<プロジェクトのフォルダ>"
// 読むもの: プロジェクトの下のファイル(node_modules、.git、dist、build、.next、out、coverage、.design-md-lint、.claude を除く)、package.json、DESIGN.md の有無
// 書くもの: なし(標準出力に 1 行の JSON。中止のときは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
// 終了コード: 0 は決めた。1 はプロジェクトのフォルダがないか DESIGN.md がない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', '.design-md-lint', '.claude']);
const KIND_OF_EXT = { '.css': 'css', '.scss': 'scss', '.html': 'html', '.htm': 'html', '.jsx': 'jsx-tsx', '.tsx': 'jsx-tsx' };
const slash = (p) => p.split(path.sep).join('/');

// プロジェクトの下のファイルを、除くフォルダを入らずに全階層で集める
function walk(root) {
  const out = [];
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP.has(e.name)) stack.push(path.join(dir, e.name)); }
      else if (e.isFile()) out.push(path.join(dir, e.name));
    }
  }
  return out.sort();
}

export function detect(project) {
  const root = path.resolve(project);
  const files = walk(root);
  const counts = {};
  for (const f of files) {
    const k = KIND_OF_EXT[path.extname(f).toLowerCase()];
    if (k) counts[k] = (counts[k] || 0) + 1;
  }
  let pkg = {};
  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  // 版の指定(^4.1.0 や ~4)の最初の数字を、メジャーの版にする
  const twSpec = deps.tailwindcss;
  const twMajor = twSpec ? (String(twSpec).match(/\d+/) || [''])[0] : '';
  const tailwind = { 版: twSpec ? twMajor : 'なし', entryのCSS: null };
  if (twMajor === '4') {
    for (const f of files.filter((x) => x.endsWith('.css'))) {
      // Tailwind v4 の entry の CSS は、@import "tailwindcss" の行を持つ(引用符は一重と二重のどちらもある)
      if (/@import\s+["']tailwindcss["']/.test(fs.readFileSync(f, 'utf8'))) { tailwind.entryのCSS = slash(path.relative(root, f)); break; }
    }
  }
  const 種類 = Object.keys(counts).sort().map((名前) => ({ 名前, 件数: counts[名前] }));
  const 対応外 = [];
  if (counts['jsx-tsx']) {
    if (tailwind.版 !== '4') 対応外.push({ 種類: 'jsx-tsx', 理由: 'Tailwind v4 を使わない JSX と TSX は、違反を確かめた組がない' });
    else if (!tailwind.entryのCSS) 対応外.push({ 種類: 'jsx-tsx', 理由: '@import "tailwindcss" を持つ CSS(entry の CSS)が見つからない' });
  }
  return { プロジェクト: slash(root), 'DESIGN.md': fs.existsSync(path.join(root, 'DESIGN.md')), 種類, tailwind, 対応外, すでにあるパッケージ: deps };
}

function main() {
  const [project] = process.argv.slice(2);
  if (!project) { console.error('理由: 引数がない。\nユーザーが次にすること: 対象プロジェクトのフォルダを渡す。'); process.exit(2); }
  if (!fs.existsSync(project) || !fs.statSync(project).isDirectory()) {
    console.error(`理由: ${project} がフォルダでない。\nユーザーが次にすること: 対象プロジェクトのフォルダのパスを確かめる。`); process.exit(1);
  }
  const r = detect(project);
  if (!r['DESIGN.md']) {
    console.error(`理由: ${r.プロジェクト}/DESIGN.md がない。\nユーザーが次にすること: DESIGN.md を、スキル generating-design-md-and-system-html で作ってから、もう一度実行する。`); process.exit(1);
  }
  guardOrExit('検出結果', r, '出力');
  console.log(JSON.stringify(r));
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
