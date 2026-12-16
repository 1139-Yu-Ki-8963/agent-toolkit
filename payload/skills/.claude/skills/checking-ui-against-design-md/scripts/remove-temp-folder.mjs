#!/usr/bin/env node
// 目的: step 8-6 で、このスキルが step 2-2 で作った一時フォルダ(照合の記録、下書き、写真を含む)を、結果のフォルダに写さずに消す。名前が checking-ui-against-design-md- で始まる一時フォルダだけを消す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の名前
// 書くもの: なし(<一時フォルダのパス> を消す)。標準出力に「消した: <パス>」の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は消した(一時フォルダが既にないときも 0)。1 は消せない。2 は呼び出しの誤り(引数が 1 つでない、名前がこのスキルの一時フォルダの名前でない)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = 'checking-ui-against-design-md-';

export function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/remove-temp-folder.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  if (!path.basename(path.resolve(tmp)).startsWith(PREFIX)) return stop(2, `${tmp} の名前が ${PREFIX} で始まらない。このスキルの一時フォルダでないので消さない。`, 'step 2-2 で作った一時フォルダのパスを渡して、もう一度実行する。');
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) {
    return stop(1, `一時フォルダ ${tmp} を消せない(${String(e.message).split('\n')[0]})。`, 'その一時フォルダを自分で消す。');
  }
  console.log(`消した: ${tmp}`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
