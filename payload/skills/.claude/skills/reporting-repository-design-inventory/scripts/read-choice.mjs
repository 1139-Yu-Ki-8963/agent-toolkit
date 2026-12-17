#!/usr/bin/env node
// 目的: step 3-8 で、ユーザーが選択の画面で保存した 部品の候補の選択.json が、形のファイルに合い、承認の一覧の版が今の確かめた部品の候補.json の版と合い、入れる候補の番号が確かめた候補にあるかを確かめる
// 引数: "<確かめた部品の候補.json のパス>" "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/部品の候補の選択.json、<確かめた部品の候補.json のパス>、references/部品の候補の選択.schema.json と部品の候補の選択.つながり.json
// 書くもの: なし(標準出力に {"入れる候補の番号"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合う。1 は選択のファイルがないか、形か版か番号が合わない。2 は呼び出しの誤りか、確かめた部品の候補.json を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ChoiceError, readApproval } from './choice-lib.mjs';

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'read-choice.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-choice.mjs" "<確かめた部品の候補.json のパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    process.stdout.write(JSON.stringify({ 入れる候補の番号: readApproval(argv[1], argv[0]) }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    return stop(2, `read-choice.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
