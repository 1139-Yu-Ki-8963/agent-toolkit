#!/usr/bin/env node
// 目的: step 3-5 で、ユーザーが選択肢か番号付きの一覧に答えた文から、入れる部品の候補の番号を読み、確かめた部品の候補.json の版を持つ承認を、結果のフォルダの 部品の候補の選択.json に追記する
// 引数: "<確かめた部品の候補.json のパス>" "<結果のフォルダ>" "<ユーザーの答えの文>"
// 読むもの: <確かめた部品の候補.json のパス>、references/確かめた部品の候補.schema.json と部品の候補の選択.schema.json
// 書くもの: <結果のフォルダ>/部品の候補の選択.json(承認を追記する。書いた直後に、形のファイルで確かめる)。標準出力に {"入れる候補の番号"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(入れない答えも 0)。1 は答えの文から番号を読めないか、番号が候補にない。2 は呼び出しの誤りか、読めないか書けない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appendApproval, ChoiceError, parseAnswer, readChecked } from './choice-lib.mjs';

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 3 || !argv[0] || !argv[1]) return stop(2, 'write-choice.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-choice.mjs" "<確かめた部品の候補.json のパス>" "<結果のフォルダ>" "<ユーザーの答えの文>" の形で、もう一度実行する。');
  try {
    const checked = readChecked(argv[0]);
    const numbers = parseAnswer(argv[2], checked.list.length);
    if (numbers === null) return stop(1, `答えの文から、候補の番号(1 から ${checked.list.length})を読めない。`, '「すべて入れる」「1,3」「1 件も入れない」のどれかの形で、もう一度答える。');
    appendApproval(argv[1], checked, numbers);
    process.stdout.write(JSON.stringify({ 入れる候補の番号: numbers }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    return stop(2, `write-choice.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
