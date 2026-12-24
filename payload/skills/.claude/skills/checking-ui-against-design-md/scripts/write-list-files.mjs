#!/usr/bin/env node
// 目的: step 8-4 で、一覧の JSON(勧める案を足したあと)から、外のファイルを読まない 1 ファイルの HTML(assets/手順の進め方/指摘の一覧の形.md の雛形の章を持つ)を、一覧の JSON と同じフォルダに書く(最初の突き合わせは 指摘の一覧.html、調べ直しは 調べ直しの結果.html)
// 引数: "<一時フォルダのパス>"
// 読むもの: list-report.mjs の buildModel が読むファイル(確定した入力.json、DESIGN.mdの規則の一覧.json、一覧の JSON)、references/ の形のファイル(確定した入力.schema.json、DESIGN.mdの規則の一覧.schema.json)
// 書くもの: <書く先のフォルダ>/指摘の一覧.html(調べ直しは 調べ直しの結果.html)。標準出力に「書いた: <パス>」の 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書けた。1 は書けないか、一時フォルダの JSON が形に合わない。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel, renderHtml, ListError, FIRST_NAME, RECHECK_NAME } from './list-report.mjs';
import { readShaped, reportStop } from './json-files.mjs';

// 理由を 1 行に収めるため、改行を空白にする。
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');
// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => p.split(path.sep).join('/');

function write(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${oneLine(reason)}\nユーザーが次にすること: ${oneLine(next)}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/write-list-files.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let model;
  let html;
  try {
    // list-report.mjs は形を確かめずに読むので、読ませる前に、このスクリプトが確かめる
    readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs');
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

export function main(argv) {
  try { return write(argv); } catch (e) { return reportStop(e, 'write-list-files.mjs'); }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
