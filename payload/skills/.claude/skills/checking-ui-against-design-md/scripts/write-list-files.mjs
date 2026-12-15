#!/usr/bin/env node
// 目的: step 8-4 で、一時フォルダの 一覧の中身.md を書く先のフォルダに写し(最初の照合は 指摘の一覧.md、調べ直しは 調べ直しの結果.md)、同じフォルダに、外のファイルを読まない 1 ファイルの HTML を書く(最初の照合は 指摘の一覧.html、調べ直しは 調べ直しの結果.html)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/一覧の中身.md と、list-report.mjs の buildModel が読むファイル
// 書くもの: <書く先のフォルダ>/指摘の一覧.md と 指摘の一覧.html(調べ直しは 調べ直しの結果.md と 調べ直しの結果.html)。書いたファイルごとに標準出力へ「書いた: <パス>」の行を出す(Markdown、HTML の順)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書けた。1 は書けない。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildModel, renderHtml, ListError, FIRST_NAME, RECHECK_NAME } from './list-report.mjs';

const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');
const slash = (p) => p.split(path.sep).join('/');

export function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${oneLine(reason)}\nユーザーが次にすること: ${oneLine(next)}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/write-list-files.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let model;
  let md;
  let html;
  try {
    model = buildModel(tmp);
    md = fs.readFileSync(path.join(tmp, '一覧の中身.md'), 'utf8');
    html = renderHtml(model, md);
  } catch (e) {
    const known = e instanceof ListError || e?.code === 'ENOENT';
    if (!known) throw e;
    return stop(2, `${e instanceof ListError ? e.message : `${path.join(tmp, '一覧の中身.md')} を読めない`}。`, 'step 8-3 の write-list-md.mjs を実行したかを確かめてから、もう一度実行する。');
  }
  const base = model.recheck ? RECHECK_NAME : FIRST_NAME;
  const files = [[path.join(model.dir, `${base}.md`), md], [path.join(model.dir, `${base}.html`), html]];
  try {
    fs.mkdirSync(model.dir, { recursive: true });
    for (const [file, text] of files) fs.writeFileSync(file, text);
  } catch (e) {
    return stop(1, `${slash(model.dir)} に一覧のファイルを書けない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
  }
  for (const [file] of files) process.stdout.write(`書いた: ${slash(file)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
