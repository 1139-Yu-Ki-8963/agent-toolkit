#!/usr/bin/env node
// 目的: 依頼の文面から検証計画書のパスを 1 つ読み取り、作業の開始をユーザーに伝える宣言に要る検証用のフォルダと題材を検証計画書から読む
// 引数: "<作業フォルダ>" "<依頼の文面>"
// 読むもの: 依頼の文面が指す検証計画書
// 書くもの: なし
// 終了コード: 0 は読み取れた。1 は中止(パスがないか、2 つ以上あるか、ファイルがない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { CHAPTERS, chapterRanges, expandHome, print, stop, usage } from './plan.mjs';

const [workDir, request] = process.argv.slice(2);
if (!workDir || request === undefined) usage('node scripts/read-request.mjs "<作業フォルダ>" "<依頼の文面>" の形で実行してください。');
const todo = '検証計画書のパスを 1 つ添えて、もう一度依頼する。';
// かぎ括弧や引用符で囲んだパスは空白を含んでよく、囲みのないパスは、空白と読点の手前までとする
const quoted = [...request.matchAll(/["'`「]([^"'`」\n]+?\.md)["'`」]/g)].map((m) => m[1]);
// 引用符で囲んだパスを、囲みのないパスの検索で 2 度数えないように除く
const rest = request.replace(/["'`「][^"'`」\n]+?\.md["'`」]/g, ' ');
// 日本語の文に続けて書いたパスを、空白と読点と括弧の手前で切り、「.md」で終える
const bare = [...rest.matchAll(/[^\s、。,()（）「」:：@]+?\.md(?![A-Za-z0-9])/g)].map((m) => m[0]);
const found = [...new Set([...quoted, ...bare])];
if (found.length !== 1) stop(found.length === 0 ? '依頼の文面に検証計画書のパスがない。' : '依頼の文面に .md のパスが 2 つ以上ある。', todo);
const file = path.resolve(workDir, expandHome(found[0]));
if (!fs.existsSync(file) || !fs.statSync(file).isFile()) stop(file + ' がない。', todo);
// 改行の形が違っても、章の行を同じに読む
const all = fs.readFileSync(file, 'utf8').split(/\r?\n/);
// 章 2 の語の定義にも「- 題材: 」の形の行があるので、章 5 の行だけを読む
let lines = [];
try {
  lines = all.slice(...chapterRanges(all)[CHAPTERS.indexOf('対象')]);
} catch {
  lines = [];
}
// 章 5 の「- 名前: 値」の行の、括弧の前をパスにする。値をバッククォートで囲んだ行も、同じ値として読む。行がないときの中止は、計画書の形を確かめる read-plan.mjs が行う
const planned = (name) => {
  // コロンの全角と半角、前後の空白の違いで、欄を見落とさないように読む
  const found = lines.map((l) => new RegExp(`^- ${name}\\s*[::]\\s*(.+)$`).exec(l)?.[1]).find(Boolean);
  // 括弧の中は説明で、バッククォートは飾りなので、パスに含めない
  return found ? expandHome(found.split(/[(（]/)[0].trim().replace(/^`|`$/g, '')) : '検証計画書に書かれていない';
};
print({ 検証計画書のパス: file, 検証用のフォルダ: planned('検証用のフォルダ'), 題材: planned('題材') });
