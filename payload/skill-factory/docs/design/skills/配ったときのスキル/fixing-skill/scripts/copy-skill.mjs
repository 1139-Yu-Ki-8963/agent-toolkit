#!/usr/bin/env node
// 目的: 対象のスキルのフォルダの全体を、直す前の写しとして、一時フォルダの中のフォルダに写す
// 引数: "<対象のスキルのフォルダ>" "<写しのフォルダ>"(写しのフォルダは、まだないフォルダ)
// 読むもの: 対象のスキルのフォルダの下のすべてのファイル(シンボリックリンクのフォルダは、たどった先)
// 書くもの: <写しのフォルダ> と、その下の写し。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は写した。1 は中止(写せない)。2 は引数の誤り
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath } from './read-markdown.mjs';

function main(argv) {
  const [target, dest] = argv;
  if (!target || !dest) {
    process.stderr.write('呼び出しの誤り: node scripts/copy-skill.mjs "<対象のスキルのフォルダ>" "<写しのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  try {
    if (fs.existsSync(dest)) throw new Error('写しのフォルダが既にある');
    fs.cpSync(fs.realpathSync(resolvePath(target)), dest, { recursive: true });
  } catch {
    stop(1, `${target} の写しを一時フォルダに作れない。`, '一時フォルダの権限と空きを確かめてから、もう一度実行する。');
  }
  process.stdout.write(`写した: ${dest}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
