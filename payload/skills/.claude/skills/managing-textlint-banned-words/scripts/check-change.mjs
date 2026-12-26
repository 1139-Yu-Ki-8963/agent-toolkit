#!/usr/bin/env node
// 目的: AI が決めた変更の内容の種別に「決まらない」がないかを確かめる
// 引数: "<変更の内容の JSON のパス>"
// 読むもの: 引数の JSON、references/変更の内容.schema.json
// 書くもの: なし
// 終了コード: 0 は、すべての種別が決まっている。1 は形に合わない。2 は引数か Ajv 一式の不足。5 は、ファイルがないか読めない。6 は「決まらない」がある。9 は想定外の失敗
import { readShaped, runWhenDirect, stop } from './guard-shape.mjs';

runWhenDirect(import.meta.url, (argv) => {
  if (argv.length !== 1 || !argv[0]) stop(2, '引数が 1 つでない', 'node check-change.mjs "<変更の内容の JSON のパス>" の形で実行する');
  const change = readShaped('変更の内容', argv[0]);
  if (!change) stop(5, `${argv[0]} がない`, '一時フォルダに書けるかを確かめてから、もう一度実行する');
  const open = change.追加と変更.filter((c) => c.種別 === '決まらない').map((c) => c.語);
  if (open.length) stop(6, `追加か変更かが決まらない語がある(${open.join('、')})`, '挙がった語を新しく追加するのか、今の登録を変えるのかを書き足してから、もう一度依頼する');
});
