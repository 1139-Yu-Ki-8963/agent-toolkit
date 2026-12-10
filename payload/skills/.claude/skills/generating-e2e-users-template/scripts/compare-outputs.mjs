#!/usr/bin/env node
// 目的: 一時フォルダの 3 つのファイル(users.env.template、fill-users-env.mjs、info/既存のアカウント.html)と出力先の同じ相対パスのファイルを比べ、ファイルごとに「ない」「同じ」「違う」を出す。
// 引数: "<書く中身のフォルダ>" "<出力先のフォルダ>"
// 読むもの: <書く中身のフォルダ> と <出力先のフォルダ> の下の 3 つのファイル(secrets/ の中は読まない)
// 書くもの: なし(標準出力に [{"file","target","state"}] の JSON を出す)
// 終了コード: 0 は比べた。2 は呼び出しの誤りか、書く中身のファイルか出力先のファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const FILES = ['users.env.template', 'fill-users-env.mjs', 'info/既存のアカウント.html'];

export function compareOutputs(srcDir, outDir) {
  return FILES.map((file) => {
    const src = fs.readFileSync(path.join(srcDir, file));
    const target = path.join(outDir, file);
    if (!fs.existsSync(target)) return { file, target, state: 'ない' };
    return { file, target, state: fs.readFileSync(target).equals(src) ? '同じ' : '違う' };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [srcDir, outDir, ...extra] = process.argv.slice(2);
  if (!srcDir || !outDir || extra.length > 0) {
    console.error('使い方: node scripts/compare-outputs.mjs "<書く中身のフォルダ>" "<出力先のフォルダ>"。2 つのフォルダのパスを渡してください。');
    process.exit(2);
  }
  try {
    console.log(JSON.stringify(compareOutputs(srcDir, outDir), null, 2));
  } catch (e) {
    console.error(`ファイルを読めない(${e.path || e.message})。このパスのファイルがあるかと、読む権限を確かめてください。`);
    process.exit(2);
  }
}
