#!/usr/bin/env node
// 目的: 雛形の一覧(assets/雛形の一覧.json)にある雛形のリソースのページの HTML をデータとして読み、ページに書かれた名前のうち、その雛形の行の ZIP の名前の形に合う名前の中で、文字の順で最も後ろの名前(名前の版が最も新しい名前)を出す。ZIP を取らず、ファイルに保存せず、認証の情報を使わない
// 引数: "<リソースのページの URL>"(雛形の一覧の行の「リソースの URL」のどれか)
// 読むもの: assets/雛形の一覧.json、引数の URL のページ
// 書くもの: 標準出力に最新の ZIP の名前の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は最新の ZIP の名前を出した。1 はページを読めないか、ページに ZIP の名前がない。2 は呼び出しの誤りか、URL が雛形の一覧のリソースの URL にないか、雛形の一覧を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readTemplates, zipRe } from './template-list.mjs';

// 雛形の一覧の行の ZIP の名前の形は、版を固定の桁の数で持つ前提なので、文字の順に並べた最後の名前が、版の最も新しい名前になる。
export function latestZipName(html, row) {
  // 名前の版の桁の数は同じなので、文字の順に並べる
  const names = [...String(html).matchAll(zipRe(row))].map((m) => m[0]).sort();
  return names.at(-1) ?? null;
}

export async function findLatest(url, row, fetchPage = fetch) {
  const r = await fetchPage(url);
  if (!r.ok) return null;
  return latestZipName(await r.text(), row);
}

async function main() {
  const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
  const args = process.argv.slice(2);
  if (args.length !== 1 || !args[0]) stop(2, 'リソースのページの URL が渡されていない。', 'node scripts/find-latest-zip.mjs "<リソースのページの URL>" の形で、もう一度実行する。');
  const url = args[0];
  let templates;
  try { templates = readTemplates(); } catch (e) { stop(2, `雛形の一覧 assets/雛形の一覧.json を読めない(${e.message})。`, 'スキルを入れ直してから、もう一度依頼する。'); }
  const row = templates.find((t) => t['リソースの URL'] === url);
  if (!row) stop(2, `URL ${url} が、雛形の一覧のどの行のリソースの URL でもない。`, 'assets/雛形の一覧.json の行の「リソースの URL」を渡して、もう一度実行する。');
  let name = null;
  try { name = await findLatest(url, row); } catch { name = null; }
  if (!name) stop(1, `${row.題名}のリソースのページ ${url} を読めないか、ページに ZIP の名前の形(${row['ZIP の名前の形']})に合う名前がない。`, 'ネットワークにつながるかを確かめてから、もう一度依頼する。ネットワークにつながらないときは、つながる場所でリソースのページから最新の ZIP を落として展開し、展開したフォルダの場所を書いて、もう一度依頼する。');
  console.log(name);
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
