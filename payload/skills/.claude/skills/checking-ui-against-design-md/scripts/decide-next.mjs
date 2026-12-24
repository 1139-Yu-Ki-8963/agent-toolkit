#!/usr/bin/env node
// 目的: step 8-7 で、終わり方と、突き合わせた結果の件数から、次に行うことを決める。終わり方が「修正まで」で、直す対象(残っている指摘と新しく出た指摘)が 1 件以上のときは「指摘を直す」、終わり方が「直した行の直しまで」で、直しで書き換えた行に新しく出た指摘が 1 件以上のときは「直した行を直す」、ほかは「終える」とする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json(終わり方)、<一時フォルダのパス>/突き合わせた結果.json(件数の remaining_count と new_on_fixed_lines)、references/確定した入力.schema.json、references/突き合わせた結果.schema.json
// 書くもの: なし。標準出力の最後の行に JSON {"次に行うこと": "指摘を直す" か "直した行を直す" か "終える", "直した行の番号": [<直しで書き換えた行に新しく出た指摘の番号>]}。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は決めた。1 は読むファイルが形に合わない。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, readShaped, reportStop } from './json-files.mjs';

export function decide(end, counts) {
  if (end === '修正まで' && counts.remaining_count >= 1) return '指摘を直す';
  if (end === '直した行の直しまで' && counts.new_on_fixed_lines.length >= 1) return '直した行を直す';
  return '終える';
}

export function main(argv) {
  try {
    if (argv.length !== 1) throw new StopError(2, 'decide-next.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/decide-next.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const [tmp] = argv;
    const input = readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    const { 件数: counts } = readShaped(path.join(tmp, '突き合わせた結果.json'), '突き合わせた結果', 'step 7-1 の compare-findings.mjs');
    process.stdout.write(`${JSON.stringify({ 次に行うこと: decide(input.終わり方, counts), 直した行の番号: counts.new_on_fixed_lines })}\n`);
    return 0;
  } catch (e) {
    return reportStop(e, 'decide-next.mjs');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
