#!/usr/bin/env node
// 目的: 書く中身のフォルダの下書きを、プロジェクトの今のファイルと比べ、書くファイルの一覧、上書きするファイルの一覧、中身が同じファイルの一覧を出す
// 引数: "<書く中身のフォルダ>" "<プロジェクトのフォルダ>"
// 読むもの: <書く中身のフォルダ> の下のすべてのファイル(0 件のときは終了コード 5)、<プロジェクトのフォルダ> の同じ相対パスのファイル、references/書く一覧.schema.json
// 書くもの: なし(標準出力に、欄「書く一覧」「上書きするファイル」「変更なし」を持つ JSON)
// 終了コード: 0 は上書きするファイルがない。1 はファイルを読めないか、出す JSON が形のファイルに合わない。2 は引数の誤り。3 は書くファイルがすべて同じ中身で、書くものがない。4 は中身が違う既存のファイルがある。5 は下書きが 0 件
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardOrExit } from './guard-shape.mjs';
import { runMain, stop } from './stop-with-reason.mjs';

// 質問と報告のパスが、どの OS でも同じ書き方になるように、区切りを「/」にそろえる
const slash = (p) => p.split(path.sep).join('/');

export function draftFiles(draft) {
  // フォルダの中の並びは OS で変わるので、一覧がいつも同じ順になるように、文字の順にそろえる
  return fs.readdirSync(draft, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => slash(path.relative(draft, path.join(e.parentPath ?? e.path, e.name)))).sort();
}

export function compareDrafts(draft, project) {
  const rows = draftFiles(draft).map((rel) => {
    const to = path.join(project, rel);
    const exists = fs.existsSync(to);
    return { rel, exists, same: exists && fs.readFileSync(to).equals(fs.readFileSync(path.join(draft, rel))) };
  });
  return {
    書く一覧: rows.filter((r) => !r.same).map((r) => ({ 書く先: slash(path.join(project, r.rel)), 一時フォルダの中のパス: slash(path.join(draft, r.rel)), 既にあるか: r.exists })),
    上書きするファイル: rows.filter((r) => r.exists && !r.same).map((r) => r.rel),
    変更なし: rows.filter((r) => r.same).map((r) => r.rel),
  };
}

function main() {
  const [draft, project] = process.argv.slice(2);
  if (!project) stop(2, '引数が 2 つない', '書く中身のフォルダとプロジェクトのフォルダを渡す');
  const r = compareDrafts(draft, project);
  if (!r.書く一覧.length && !r.変更なし.length) stop(5, `${draft} に下書きがない`, 'スキルをもう一度最初から実行する');
  guardOrExit('書く一覧', r, '出力');
  console.log(JSON.stringify(r, null, 2));
  process.exitCode = r.上書きするファイル.length ? 4 : r.書く一覧.length ? 0 : 3;
}
// リンクを通ったパスで実行しても動くように、実体のパスで、直接の実行かを見分ける
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main, '一時フォルダとプロジェクトのフォルダを読めるかを確かめてから、もう一度実行する');
