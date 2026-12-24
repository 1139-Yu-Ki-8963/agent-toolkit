#!/usr/bin/env node
// 目的: プロジェクトに書いたファイルが、書く中身のフォルダの下書きと 1 字も違わないかを確かめる
// 引数: "<書く中身のフォルダ>" "<プロジェクトのフォルダ>"
// 読むもの: <書く中身のフォルダ> の下のすべてのファイル(0 件のときは終了コード 5)、<プロジェクトのフォルダ> の同じ相対パスのファイル
// 書くもの: なし(止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
// 終了コード: 0 は、すべてのファイルが下書きと同じ。1 は、ないか中身が違うファイルがあるか、ファイルを読めない。2 は引数の誤り。5 は下書きが 0 件
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareDrafts } from './compare-drafts.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

function main() {
  const [draft, project] = process.argv.slice(2);
  if (!project) stop(2, '引数が 2 つない', '書く中身のフォルダとプロジェクトのフォルダを渡す');
  const r = compareDrafts(draft, project);
  if (!r.書く一覧.length && !r.変更なし.length) stop(5, `${draft} に下書きがない`, 'スキルをもう一度最初から実行する');
  if (r.書く一覧.length) stop(1, `書いたファイルが下書きと違う(${r.書く一覧.map((x) => x.書く先).join('、')})`, '挙がったファイルに書けるかと、ファイルを書いた直後に中身を変える hook がないかを確かめてから、もう一度実行する');
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する');
