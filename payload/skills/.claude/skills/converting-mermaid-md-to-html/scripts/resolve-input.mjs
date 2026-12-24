#!/usr/bin/env node
// 目的: md ファイルのパスと出力先のフォルダを絶対パスに整え、md を読めるかを確かめ、題名を決める
// 引数: "<md ファイルのパス>" "<出力先のフォルダ>" [--title "<題名>"](題名を指定したときだけ付ける)
// 読むもの: <md ファイルのパス> の md
// 書くもの: なし(欄「md ファイルのパス」「出力先のフォルダ」「題名」を持つ JSON を標準出力に出す)
// 終了コード: 0 は決めた。2 は引数の誤り。5 は md を読めない。6 はホームのフォルダか現在のフォルダを得られない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class StopError extends Error {
  constructor(code, reason, next) {
    super(reason);
    this.code = code;
    this.next = next;
  }
}

// 中止の表示に写す 2 行を標準エラーに出し、終了コードを返す。
export function reportStop(e) {
  if (!(e instanceof StopError)) throw e;
  console.error(`理由: ${e.message}`);
  console.error(`ユーザーが次にすること: ${e.next}`);
  return e.code;
}

// Windows の区切りも「/」にそろえ、どの OS でも、あとの step のコマンドとチャットの表示に同じ形で渡せるようにする。
export const toSlash = (p) => p.split(path.sep).join('/');

// チャットに出すパスは、作業フォルダ(現在のフォルダ)からの相対パスとする。
export const shownPath = (p) => toSlash(path.relative(process.cwd(), p));

// 先頭の「~」をホームのフォルダに置き換え、相対パスは現在のフォルダを基準にする。末尾の「/」は path.resolve が除く。
export function toAbsolute(p) {
  let full;
  try {
    // 「~」だけか、「~」の直後が区切りのときだけホームを指す(「~memo」のような名前は、そのまま扱う)。
    full = path.resolve(/^~(?=$|[\\/])/.test(p) ? path.join(os.homedir(), p.slice(1)) : p);
  } catch {
    throw new StopError(6, 'ホームのフォルダか現在のフォルダを得られない。', '絶対パスで指定してから、もう一度実行する。');
  }
  return toSlash(full);
}

// 先頭の frontmatter とコードブロックの外で、最初に「# 」で始まる行の「# 」より後ろを返す。なければ null を返す。
export function findTitle(md) {
  // 先頭の BOM と行末の CR は、行の文字として数えない。
  const lines = md.replace(/^\uFEFF/, '').split(/\r?\n/);
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  let fence = '';
  for (const line of lines.slice(end + 1)) {
    // コードブロックの開きと閉じは、字下げが 3 つまでの、3 つ以上続くバッククォートの行とする。閉じる行は、開いた行と同じか長い。
    const mark = line.match(/^ {0,3}(`{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1].length >= fence.length && mark[2].trim() === '') fence = '';
      continue;
    }
    // 開く行のバッククォートの後ろにバッククォートがある行は、1 行の中のコードなので、開きに数えない。
    if (mark && !mark[2].includes('`')) {
      fence = mark[1];
      continue;
    }
    if (line.startsWith('# ')) return line.slice(2);
  }
  return null;
}

export function resolveInput(mdPath, outDir, title) {
  const md = toAbsolute(mdPath);
  const out = toAbsolute(outDir);
  let text;
  try {
    text = fs.readFileSync(md, 'utf8');
  } catch {
    throw new StopError(5, `${md} を読めない。`, 'パスを直してから、もう一度実行する。');
  }
  // ファイル名から除くのは、末尾の「.md」だけとする。
  return { 'md ファイルのパス': md, '出力先のフォルダ': out, 題名: title ?? findTitle(text) ?? path.basename(md).replace(/\.md$/, '') };
}

function main(argv) {
  const [md, out, flag, title] = argv;
  try {
    if (!md || !out || !(argv.length === 2 || (argv.length === 4 && flag === '--title' && title))) {
      throw new StopError(2, '引数の数か形が違う。', 'node scripts/resolve-input.mjs "<md ファイルのパス>" "<出力先のフォルダ>" [--title "<題名>"] の形にしてから、もう一度実行する。');
    }
    console.log(JSON.stringify(resolveInput(md, out, title), null, 2));
    return 0;
  } catch (e) {
    return reportStop(e);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
