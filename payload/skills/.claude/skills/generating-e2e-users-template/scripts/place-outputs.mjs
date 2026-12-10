#!/usr/bin/env node
// 目的: 一時フォルダのファイル 1 つを出力先のパスに写す(フォルダがなければ作る。secrets/ の下には写さない)。
// 引数: "<写すファイルのパス>" "<書く先のパス>"
// 読むもの: <写すファイルのパス>
// 書くもの: <書く先のパス>(名前が .mjs のファイルは、実行できる形にする)
// 終了コード: 0 は写した。1 は書く先が secrets/ の下か、写せない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function placeOutput(src, dest) {
  // 書く先のパスの途中に secrets のフォルダがあるときは、パスワードのファイルの置き場なので写さない
  if (path.resolve(dest).split(path.sep).includes('secrets')) throw Object.assign(new Error('secrets'), { code: 'SECRETS' });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  if (dest.endsWith('.mjs')) fs.chmodSync(dest, 0o755);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [src, dest, ...extra] = process.argv.slice(2);
  if (!src || !dest || extra.length > 0) {
    console.error('使い方: node scripts/place-outputs.mjs "<写すファイルのパス>" "<書く先のパス>"。2 つのパスを渡してください。');
    process.exit(2);
  }
  try {
    placeOutput(src, dest);
    console.log(`写した: ${dest}`);
  } catch (e) {
    if (e.code === 'SECRETS') console.error(`${dest} は secrets/ の下のパス。secrets/ の外の書く先を渡してください。`);
    else console.error(`${dest} に写せない(${e.code || e.message})。出力先のフォルダの権限を確かめてください。`);
    process.exit(1);
  }
}
