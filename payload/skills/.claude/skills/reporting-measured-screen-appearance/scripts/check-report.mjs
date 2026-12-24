#!/usr/bin/env node
// 目的: step 5-4 で、スクリプトが結果のフォルダに直接書いた .gitignore と報告の HTML が、書く先にあり、空でなく、報告の HTML が最後まで書かれていることを確かめる
// 引数: "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/.gitignore、<結果のフォルダ>/画面の見た目の現状調査結果.html
// 書くもの: なし(標準出力に「確かめた: <HTML のパス>」の 1 行)。外れたときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて合う。1 は外れたファイルがある。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HTML_NAME } from './build-report.mjs';

export function problems(folder) {
  const out = [];
  for (const name of ['.gitignore', HTML_NAME]) {
    const file = path.join(folder, name);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { out.push(`${file} がない`); continue; }
    const body = fs.readFileSync(file, 'utf8').trim();
    if (!body) out.push(`${file} が空である`);
    else if (name === HTML_NAME && !body.endsWith('</html>')) out.push(`${file} が、最後の </html> まで書かれていない`);
  }
  return out;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, 'check-report.mjs の引数が、結果のフォルダの 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-report.mjs" "<結果のフォルダ>" の形で、もう一度実行する。');
  const found = problems(argv[0]);
  if (found.length) return stop(1, `結果のフォルダに書いたファイルが、確かめに外れた(${found.join('。')})。`, '結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。');
  process.stdout.write(`確かめた: ${path.join(argv[0], HTML_NAME)}\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
