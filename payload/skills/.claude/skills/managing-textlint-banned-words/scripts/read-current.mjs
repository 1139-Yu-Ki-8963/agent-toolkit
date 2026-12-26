#!/usr/bin/env node
// 目的: 今の禁止語の辞書、textlint の設定、settings.json を読み、hooks の登録の状態と次に行うことを決めて標準出力の JSON に出し、変更の内容を書き直す前の、語の項目と試験の結果と見送りを片付ける
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/変更の内容.json と 見送った項目.json(あるときだけ)、references/変更の内容.schema.json、references/見送った項目.schema.json、<設定のフォルダ>/ai-words-dict.json、<設定のフォルダ>/.textlintrc.json、<settings.json のパス>
// 書くもの: <一時フォルダのパス>/見送った項目.json(依頼が変わった語を除いたもの。あるときだけ)。語の項目.json と 試験の結果.json を消す
// 終了コード: 0 は読めた。1 は変更の内容が形に合わない。2 は引数か Ajv 一式の不足。5 は、ファイルを読めないか書けないか、JSON として解析できない。9 は想定外の失敗
import fs from 'node:fs';
import path from 'node:path';
import { readShaped, runWhenDirect, writeShaped } from './guard-shape.mjs';
import { nextAction, readState, requestText, TEMP, twoArgs } from './registration.mjs';

export function summarize(state) {
  const next = nextAction(state);
  return {
    次に行うこと: next,
    設定のフォルダ: state.folder,
    'settings.json のパス': state.files[2].パス,
    hooksの状態: state.hooks,
    ないファイル: state.files.filter((f) => f.今 === null).map((f) => f.パス),
    変更のないファイル: next === '一覧だけを表示する' ? state.files.map((f) => f.パス) : [],
  };
}

// 変更の番号は変更の内容の並びで決まるので、書き直したあとに前の回の番号を使うと、別の語に当たる
function clearPrevious(temp, change) {
  for (const name of [TEMP.語の項目, TEMP.試験の結果]) fs.rmSync(path.join(temp, name), { force: true });
  const file = path.join(temp, TEMP.見送った項目);
  const dropped = readShaped('見送った項目', file);
  if (dropped) writeShaped('見送った項目', file, { ...dropped, 見送った項目: dropped.見送った項目.filter((d) => d.依頼の文字列 === requestText(change, d.語)) });
}

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'read-current.mjs');
  const state = readState(temp, tools);
  clearPrevious(temp, state.change);
  console.log(JSON.stringify(summarize(state), null, 2));
});
