#!/usr/bin/env node
// 目的: 禁止語の辞書を読み、語の数と項目の数の見出しと、項目ごとの表を持つ、禁止語の一覧を標準出力に出す
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/変更の内容.json と references/変更の内容.schema.json、<設定のフォルダ>/ai-words-dict.json、<設定のフォルダ>/.textlintrc.json、<settings.json のパス>
// 書くもの: なし
// 終了コード: 0 は出した。1 は変更の内容が形に合わない。2 は引数か Ajv 一式の不足。5 は、辞書がないか読めない。9 は想定外の失敗
import { runWhenDirect, stop } from './guard-shape.mjs';
import { readState, twoArgs } from './registration.mjs';

// 表の列の区切りと行の区切りに読まれないように、| の前に \ を置き、改行を空白にする
const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function listText(entries) {
  const words = new Set(entries.map((e) => e.word));
  const head = `禁止語の一覧(${words.size} 語、${entries.length} 項目)`;
  if (!entries.length) return `${head}\n\n登録された語はありません。`;
  const rows = entries.map((e) => [e.word, e.usage, (e.flagged ?? []).join(' / '), (e.allowed ?? []).join(' / '), e.replacement].map(cell).join(' | '));
  return [head, '', '| 語 | 止める形 | 当てる例文 | 当てない例文 | 言い換え |', '|---|---|---|---|---|', ...rows.map((r) => `| ${r} |`)].join('\n');
}

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'show-list.mjs');
  const { dictionary, files } = readState(temp, tools);
  if (!dictionary) stop(5, `${files[0].パス} がない`, '設定のフォルダのパスを確かめてから、もう一度実行する');
  console.log(listText(dictionary.entries));
});
