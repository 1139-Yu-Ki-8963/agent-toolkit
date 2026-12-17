#!/usr/bin/env node
// 目的: step 8-5 で、スクリプトが最終の置き場に直接書いた一覧のファイル(指摘の一覧.json と 指摘の一覧.html。調べ直しは 調べ直しの結果.json と 調べ直しの結果.html)が、どちらもあるかを確かめる。ファイルを書くツールに掛かる hook は、スクリプトが直接書いたファイルには掛からないため、このスクリプトが書いたファイルの有無を確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json、書いたファイル
// 書くもの: なし。標準出力に「確かめた: 2 ファイル」
// 終了コード: 0 はすべてある。1 はないファイルがある。2 は呼び出しの誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const slash = (p) => String(p).split(path.sep).join('/');

export function checkFiles(files) {
  const problems = [];
  for (const file of files) if (!fs.existsSync(file)) problems.push(`${slash(file)} の検査「書く先のファイルがある」に合わない(ファイルがない)`);
  return { problems };
}

export function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [tmp, ...rest] = argv;
  if (!tmp || rest.length > 0) return stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let input;
  try { input = JSON.parse(fs.readFileSync(path.join(tmp, '確定した入力.json'), 'utf8')); } catch { return stop(2, `${slash(tmp)}/確定した入力.json を読めない。`, 'step 2-3 で確定した入力を書いた一時フォルダのパスを渡して、もう一度実行する。'); }
  const re = input.調べ直しか === '調べ直し';
  const dir = re ? input.書く先のフォルダ : input.結果のフォルダ;
  const base = re ? '調べ直しの結果' : '指摘の一覧';
  const files = ['json', 'html'].map((e) => path.join(dir, `${base}.${e}`));
  const { problems } = checkFiles(files);
  if (problems.length > 0) return stop(1, `${problems.join('。')}。`, '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。');
  process.stdout.write(`確かめた: ${files.length} ファイル\n`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
