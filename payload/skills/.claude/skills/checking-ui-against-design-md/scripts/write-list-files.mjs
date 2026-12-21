#!/usr/bin/env node
// 目的: step 8-4 で、一覧の JSON(勧める案を足したあと)から、外のファイルを読まない 1 ファイルの HTML を、一覧の JSON と同じフォルダに書く(最初の突き合わせは 指摘の一覧.html、調べ直しは 調べ直しの結果.html)
// 引数: "<一時フォルダのパス>"
// 読むもの: list-report.mjs の buildModel が読むファイル(確定した入力.json、DESIGN.mdの規則の一覧.json、一覧の JSON)
// 書くもの: <書く先のフォルダ>/指摘の一覧.html(調べ直しは 調べ直しの結果.html)。標準出力に「書いた: <パス>」の 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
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
  let html;
  try {
    model = buildModel(tmp);
    html = renderHtml(model);
  } catch (e) {
    if (!(e instanceof ListError)) throw e;
    return stop(2, `${e.message}。`, 'step 8-3 の write-recommendations.mjs を実行したかを確かめてから、もう一度実行する。');
  }
  const file = path.join(model.dir, `${model.recheck ? RECHECK_NAME : FIRST_NAME}.html`);
  try {
    fs.mkdirSync(model.dir, { recursive: true });
    fs.writeFileSync(file, html);
  } catch (e) {
    return stop(1, `${slash(model.dir)} に一覧の HTML を書けない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
  }
  process.stdout.write(`書いた: ${slash(file)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
