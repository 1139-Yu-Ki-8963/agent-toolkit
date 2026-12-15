#!/usr/bin/env node
// 目的: step 8-3 で、一時フォルダのファイルから一覧の Markdown の中身を作り(list-report.mjs の buildModel と renderMd)、一時フォルダの 一覧の中身.md に書き、check-list-md.mjs の check で雛形と一覧の JSON に合うかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: list-report.mjs の buildModel が読むファイル(確定した入力.json、画面のファイルと当てる節の組.json、DESIGN.mdの規則の一覧.json、外した指摘.json、勧める案.json、突き合わせた結果.json、測った値.json、一覧の JSON)
// 書くもの: <一時フォルダのパス>/一覧の中身.md。標準出力の最後の行に {"指摘の数", "決めてもらうことの数"} の JSON。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合格。1 は確かめに合わない(スキルの誤り)。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildModel, renderMd, ListError } from './list-report.mjs';
import { check } from './check-list-md.mjs';

const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');

export function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${oneLine(reason)}\nユーザーが次にすること: ${oneLine(next)}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/write-list-md.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let model;
  let md;
  try {
    model = buildModel(tmp);
    md = renderMd(model);
  } catch (e) {
    if (!(e instanceof ListError)) throw e;
    return stop(2, `${e.message}。`, '理由の step で、そのファイルを書いたかを確かめてから、もう一度実行する。');
  }
  const file = path.join(tmp, '一覧の中身.md');
  try {
    fs.writeFileSync(file, md);
  } catch (e) {
    return stop(2, `${file} を書けない(${e.code ?? e.message})。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。');
  }
  const { errors, counts } = check(md, model.input, model.list, model.ranks, model.dropped);
  if (errors.length > 0) return stop(1, `${file} が雛形と一覧の JSON に合わない。${errors.map(oneLine).join('。')}。`, 'このスクリプトか雛形(references/指摘の一覧の形.md)の誤りなので、その理由の行を添えて知らせる。');
  process.stdout.write(`${JSON.stringify(counts)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
