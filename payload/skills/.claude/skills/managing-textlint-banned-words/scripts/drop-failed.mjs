#!/usr/bin/env node
// 目的: 試験に通らなかった項目を、辞書に入れない理由と代わりの方法を添えて、見送った項目の JSON に加える
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"
// 読むもの: <一時フォルダのパス>/変更の内容.json、試験の結果.json、案/ai-words-dict.json、見送った項目.json(あるときだけ)、references/変更の内容.schema.json、references/試験の結果.schema.json、references/見送った項目.schema.json
// 書くもの: <一時フォルダのパス>/見送った項目.json
// 終了コード: 0 は加えた。1 は一時フォルダの JSON が形に合わない。2 は引数か Ajv 一式の不足。5 は、ファイルがないか、読めないか書けない。9 は想定外の失敗
import path from 'node:path';
import { readJson, readShaped, runWhenDirect, stop, writeShaped } from './guard-shape.mjs';
import { PROPOSAL, requestText, TEMP, twoArgs } from './registration.mjs';

export function dropFailed(result, entries, change, before) {
  // 試験の結果の項目は、辞書の案の項目と同じ順で並ぶので、同じ位置の項目を対応させる
  const added = result.項目.flatMap((r, i) => (r.合否 === '通らない'
    ? [{ 語: r.語, 使い方: r.使い方, 理由: '前後の形が同じで意味だけが違うので、textlint では分けられない', 代わり: '文章の書き方の規約に違反の例として追加する', 項目の文字列: JSON.stringify(entries[i]), 依頼の文字列: requestText(change, r.語) }] : []));
  return { 版: '1', 見送った項目: [...(before?.見送った項目 ?? []), ...added] };
}

runWhenDirect(import.meta.url, (argv) => {
  const [temp] = twoArgs(argv, 'drop-failed.mjs');
  const result = readShaped('試験の結果', path.join(temp, TEMP.試験の結果));
  const dictionary = readJson(path.join(temp, PROPOSAL, 'ai-words-dict.json'));
  const change = readShaped('変更の内容', path.join(temp, TEMP.変更の内容));
  if (!result || !dictionary || !change) stop(5, `${temp} に、変更の内容か試験の結果か辞書の案がない`, 'スキルを最初から実行し直す');
  const file = path.join(temp, TEMP.見送った項目);
  writeShaped('見送った項目', file, dropFailed(result, dictionary.entries, change, readShaped('見送った項目', file)));
});
