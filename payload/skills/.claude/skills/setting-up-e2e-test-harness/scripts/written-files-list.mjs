#!/usr/bin/env node
// 目的: 1 回の実行の中で、スキルが書いたファイルの e2e のフォルダからのパスの一覧を、一時フォルダの JSON に控え、読む部品を渡す。ほかのスクリプトが import して使う
// 引数: なし(import して使う)
// 読むもの: 渡された一覧の JSON(<一時フォルダのパス>/この実行で書いたファイル.json)と、その形の references/この実行で書いたファイル.schema.json
// 書くもの: 渡された一覧の JSON(addWritten を呼んだときだけ)
// 終了コード: なし(import して使う。一覧の JSON が形に合わないときは、「理由: 」と「ユーザーが次にすること: 」の 2 行を標準エラーに出し、読んだスクリプトを 2 で終える)
import fs from 'node:fs';
import { formErrors } from './form-errors.mjs';

// 一覧の JSON がまだないときは、この実行でまだ何も書いていないので、空とする。
export function readWritten(listFile) {
  if (!listFile || !fs.existsSync(listFile)) return [];
  let v = null;
  try { v = JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch { v = null; }
  if (formErrors('この実行で書いたファイル', v).length > 0) {
    console.error(`理由: ${listFile} が、この実行で書いたファイルのパスの配列の JSON でない。`);
    console.error(`ユーザーが次にすること: ${listFile} を消してから、もう一度依頼する。`);
    process.exit(2);
  }
  return v;
}

// 同じパスを 2 回書いたときも、一覧には 1 回だけ置く。
export function addWritten(listFile, rels) {
  const now = readWritten(listFile);
  for (const r of rels) if (!now.includes(r)) now.push(r);
  fs.writeFileSync(listFile, JSON.stringify(now, null, 2) + '\n');
}
