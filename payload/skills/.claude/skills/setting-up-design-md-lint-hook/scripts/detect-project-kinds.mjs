#!/usr/bin/env node
// 目的: 対象プロジェクトの拡張子と package.json から、画面のファイルの種類(css、scss、html、jsx-tsx)の件数と、Tailwind の版と entry の CSS と、すでに入っているパッケージの版を決める
// 引数: "<プロジェクトのフォルダ>" "<検出結果の JSON を書くパス>"
// 読むもの: プロジェクトの全階層の、拡張子が css、scss、html、htm、jsx、tsx のファイル(node_modules、.git、dist、build、.next、out、coverage、.design-md-lint、.claude の下を除く。0 件のときは、種類を空の配列にする)、package.json(あるときだけ)、DESIGN.md の有無、references/検出結果.schema.json
// 書くもの: 検出結果の JSON。止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行
// 終了コード: 0 は決めた。1 はプロジェクトのフォルダがないか、DESIGN.md がないか、package.json かファイルを読めないか、結果の JSON が形のファイルに合わないか、結果の JSON を書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJson } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', '.design-md-lint', '.claude']);
const KIND_OF_EXT = { '.css': 'css', '.scss': 'scss', '.html': 'html', '.htm': 'html', '.jsx': 'jsx-tsx', '.tsx': 'jsx-tsx' };
// 結果の JSON とプロジェクトの設定が、どの OS で作っても同じパスの書き方になるように、区切りを「/」にそろえる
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
  // フォルダの中の並びは OS で変わるので、どの PC でも同じ entry の CSS を選ぶために、文字の順にそろえる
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
  if (fs.existsSync(pkgPath)) {
    try { pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')); } catch (e) { throw new Error(`${slash(pkgPath)} を JSON として読めない。${e.message}`); }
  }
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const twSpec = deps.tailwindcss;
  // 版の指定は ^4.1.0 や ~4 のように記号が付き、v4 かどうかを比べられるのは最初の数字だけなので、それを取り出す
  const twMajor = twSpec ? (String(twSpec).match(/\d+/) || [''])[0] : '';
  const tailwind = { 版: twSpec ? twMajor : 'なし', entryのCSS: null };
  if (twMajor === '4') {
    for (const f of files.filter((x) => x.endsWith('.css'))) {
      // Tailwind v4 の entry の CSS は @import "tailwindcss" の行を持つが、引用符と空白の書き方は人で違うので、どちらの引用符も受ける
      if (/@import\s+["']tailwindcss["']/.test(fs.readFileSync(f, 'utf8'))) { tailwind.entryのCSS = slash(path.relative(root, f)); break; }
    }
  }
  // 数えた順はファイルの名前で変わるので、同じ種類の組なら同じ JSON になるように並べる
  const 種類 = Object.keys(counts).sort().map((名前) => ({ 名前, 件数: counts[名前] }));
  const 対応外 = [];
  if (counts['jsx-tsx']) {
    if (tailwind.版 !== '4') 対応外.push({ 種類: 'jsx-tsx', 理由: 'Tailwind v4 を使わない JSX と TSX は、違反を確かめた組がない' });
    else if (!tailwind.entryのCSS) 対応外.push({ 種類: 'jsx-tsx', 理由: '@import "tailwindcss" を持つ CSS(entry の CSS)が見つからない' });
  }
  return { プロジェクト: slash(root), 'DESIGN.md': fs.existsSync(path.join(root, 'DESIGN.md')), 種類, tailwind, 対応外, すでにあるパッケージ: deps };
}

function main() {
  const [project, out] = process.argv.slice(2);
  if (!out) stop(2, '引数が 2 つない', '対象プロジェクトのフォルダと、検出結果の JSON を書くパスを渡す');
  if (!fs.existsSync(project) || !fs.statSync(project).isDirectory()) stop(1, `${project} がフォルダでない`, '対象プロジェクトのフォルダのパスを確かめてから、もう一度実行する');
  const r = detect(project);
  if (!r['DESIGN.md']) stop(1, `${r.プロジェクト}/DESIGN.md がない`, 'DESIGN.md を、スキル generating-design-md-and-system-html で作ってから、もう一度実行する');
  writeJson('検出結果', out, r);
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '理由の行のファイルとフォルダを読めるかと、package.json が JSON の形かを確かめてから、もう一度実行する');
