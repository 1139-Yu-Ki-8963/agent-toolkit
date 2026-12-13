#!/usr/bin/env node
// 目的: デジタル庁デザインシステムのリソースのページの HTML をデータとして読み、ページに書かれた dads-markdown-<8 桁の日付>.zip の名前のうち、日付の最も新しい名前を出す。ZIP を取らず、ファイルに保存せず、認証の情報を使わない
// 引数: "<リソースのページの URL>"
// 読むもの: 引数の URL のページ
// 書くもの: 標準出力に最新の ZIP の名前の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は最新の ZIP の名前を出した。1 はページを読めないか、ページに ZIP の名前がない。2 は呼び出しの誤り
import { pathToFileURL } from 'node:url';

// 名前の日付は 8 桁の YYYYMMDD なので、文字の順に並べた最後の名前が、日付の最も新しい名前になる。
export function latestZipName(html) {
  const names = [...String(html).matchAll(/dads-markdown-\d{8}\.zip/g)].map((m) => m[0]).sort();
  return names.at(-1) ?? null;
}

export async function findLatest(url, fetchPage = fetch) {
  const r = await fetchPage(url);
  if (!r.ok) return null;
  return latestZipName(await r.text());
}

async function main() {
  const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
  const args = process.argv.slice(2);
  if (args.length !== 1 || !args[0]) stop(2, 'リソースのページの URL が渡されていない。', 'node scripts/find-latest-zip.mjs "<リソースのページの URL>" の形で、もう一度実行する。');
  const url = args[0];
  let name = null;
  try { name = await findLatest(url); } catch { name = null; }
  if (!name) stop(1, `デジタル庁デザインシステムのリソースのページ ${url} を読めないか、ページに dads-markdown-<8 桁の日付>.zip の名前がない。`, 'ネットワークにつながるかを確かめてから、もう一度依頼する。ネットワークにつながらないときは、つながる場所でリソースのページから最新の dads-markdown-<8 桁の日付>.zip を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。');
  console.log(name);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
