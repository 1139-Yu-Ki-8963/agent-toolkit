#!/usr/bin/env node
// 目的: step 3-7 で、10 件ずつの組ごとの、ユーザーの答えの文のファイルから、入れる部品の候補の番号を読み、聞いた候補の 1 件ごとの答えと中身のハッシュを、1 つの承認にまとめて、結果のフォルダの 部品の候補の選択.json に追記する
// 引数: "<確かめた部品の候補.json のパス>" "<結果のフォルダ>"
// 読むもの: <確かめた部品の候補.json のパス>、同じフォルダの 候補への答え-<組の番号>.txt、<結果のフォルダ>/部品の候補の選択.json(あるときだけ。読む直前に、形のファイルで確かめる)、その候補が挙げるプロジェクトのファイル、<結果のフォルダ>/画面の見た目の現状調査結果.json、references/画面の見た目の現状調査結果.schema.json(inventory-file.mjs 経由)、references/確かめた部品の候補.schema.json と確かめた部品の候補.つながり.json と部品の候補の選択.schema.json と部品の候補の選択.つながり.json(choice-lib.mjs 経由)
// 書くもの: <結果のフォルダ>/部品の候補の選択.json(承認を追記する。書いた直後に、形のファイルで確かめる)。標準出力に、終了コード 0 のときは {"入れる候補の番号"}、1 と 5 のときは {"聞く候補の件数", "聞く候補の番号", "質問の文の一覧"(読めない組だけの、組、質問の文、答えの文のパス)}の 1 行の JSON。0 でないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(1 件も入れない答えも 0)。1 と 5 は番号を読めないか、番号がその組の候補にない答えの文か、答えの文のファイルがない組がある(1 は聞く候補が 4 件以下、5 は 5 件以上)。2 は呼び出しの誤りか、読むファイルを読めないか形に合わないか、書けない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appendApproval, askCode, askOutput, ChoiceError, projectOf, readAnswers, readChecked } from './choice-lib.mjs';

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || argv.some((a) => !a)) return stop(2, 'write-choice.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-choice.mjs" "<確かめた部品の候補.json のパス>" "<結果のフォルダ>" の形で、もう一度実行する。');
  try {
    const checked = readChecked(argv[0], projectOf(argv[1]));
    const { asked, numbers, unread } = readAnswers(checked, argv[1]);
    if (unread.length > 0) {
      process.stdout.write(JSON.stringify(askOutput(asked, unread)) + '\n');
      return stop(askCode(asked), `候補の番号を読めない答えの組がある(${unread.map((q) => `${q.組} 組目`).join('、')})。`, '「すべて」「1,3」「1 件も入れない」のどれかの形で、もう一度答える。');
    }
    appendApproval(argv[1], checked, asked, numbers);
    process.stdout.write(JSON.stringify({ 入れる候補の番号: numbers }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof ChoiceError) return stop(e.code, e.reason, e.next);
    return stop(2, `write-choice.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '結果のフォルダの権限を確かめてから、もう一度実行する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
