#!/usr/bin/env node
// 目的: 実行者がファイルを書くツールで書いた対象のスキルのファイルが、一時フォルダの 書く中身/ か 戻す中身/ の同じ相対パスのファイルと、1 字も違わないかを確かめる
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>" <書く中身|戻す中身>
// 読むもの: <一時フォルダのパス>/<書く中身|戻す中身>/ の下のすべてのファイル(フォルダがないときは 0 件)と、対象のスキルのフォルダの下の同じ相対パスのファイル
// 書くもの: なし(標準出力に件数の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 はすべて同じ(0 件のときも 0)。1 は中止(中身が違うか、書く先のファイルを読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath } from './read-markdown.mjs';
import { shown } from './apply-fixes.mjs';

const FOLDERS = ['書く中身', '戻す中身'];

function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

// 書く中身のフォルダの相対パスごとに、書く先のファイルとバイトの並びで比べ、違うファイルの相対パスを返す
export function differentFiles(contentDir, root) {
  const bad = [];
  for (const f of listFiles(contentDir)) {
    let dest = null;
    try { dest = fs.readFileSync(path.join(root, f)); } catch { dest = null; }
    if (dest === null || !dest.equals(fs.readFileSync(path.join(contentDir, f)))) bad.push(f);
  }
  return { files: listFiles(contentDir), bad };
}

function main(argv) {
  const [tmp, target, folder] = argv;
  if (!tmp || !target || !FOLDERS.includes(folder)) {
    process.stderr.write('呼び出しの誤り: node scripts/check-written.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" <書く中身|戻す中身> の形で実行してください。\n');
    return 2;
  }
  const contentDir = path.join(tmp, folder);
  const { files, bad } = differentFiles(contentDir, resolvePath(target));
  if (bad.length > 0) {
    stop(1, `${bad.map((f) => shown(target, f)).join('、')} の中身が、${contentDir} の同じ相対パスのファイルと違う。`, `${files.map((f) => shown(target, f)).join('、')} を、版の記録(git など)で元に戻してから、もう一度実行する。`);
  }
  process.stdout.write(`同じ中身: ${files.length} 件\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
