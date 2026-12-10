#!/usr/bin/env node
// 目的: 書く中身のフォルダの 3 つのファイル(users.env.template、fill-users-env.mjs、info/既存のアカウント.html)を出力先のフォルダの今の中身と比べ、中身が同じファイルを書かずに、ないファイルを書く。中身が違うファイルがあるときは、--overwrite がなければ何も書かずに上書きするパスの一覧を出し、--overwrite があれば違うファイルも上書きする(フォルダがなければ作る。secrets/ の下には書かない)。
// 引数: "<書く中身のフォルダ>" "<出力先のフォルダ>" [--overwrite]
// 読むもの: <書く中身のフォルダ> と <出力先のフォルダ> の下の 3 つのファイル(compare-outputs.mjs の関数で比べる。secrets/ の中は読まない)
// 書くもの: <出力先のフォルダ> の下の 3 つのファイルのうち、「ない」のファイル(--overwrite のときは「違う」のファイルも)。名前が .mjs のファイルは、実行できる形にする。標準出力に、ファイルごとの {"file","target","state"} の比べた結果の JSON を出す。終了コード 1 のときは、上書きするパスの一覧の JSON を出す
// 終了コード: 0 は書いた(書くファイルがないときも 0)。1 は中身が違うファイルがあり、--overwrite がないので書かなかった。2 は呼び出しの誤りか、書く先が secrets/ の下か、読めないか書けない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compareOutputs } from './compare-outputs.mjs';

export function placeOutput(src, dest) {
  // 書く先のパスの途中に secrets のフォルダがあるときは、パスワードのファイルの置き場なので写さない
  if (path.resolve(dest).split(path.sep).includes('secrets')) throw Object.assign(new Error('secrets'), { code: 'SECRETS' });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  if (dest.endsWith('.mjs')) fs.chmodSync(dest, 0o755);
}

// 比べた結果のうち、書くファイルを選ぶ。「同じ」は書かず、「違う」は overwrite のときだけ書く
export function filesToWrite(results, overwrite) {
  return results.filter((r) => r.state === 'ない' || (overwrite && r.state === '違う'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');
  const [srcDir, outDir, ...extra] = args.filter((a) => a !== '--overwrite');
  if (!srcDir || !outDir || extra.length > 0 || args.filter((a) => a.startsWith('--')).length > (overwrite ? 1 : 0)) {
    console.error('理由: 引数が、node scripts/place-outputs.mjs "<書く中身のフォルダ>" "<出力先のフォルダ>" [--overwrite] の形でない。');
    console.error('ユーザーが次にすること: 2 つのフォルダのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  if (path.resolve(outDir).split(path.sep).includes('secrets')) {
    console.error(`理由: ${outDir} は secrets/ の下のパス。`);
    console.error('ユーザーが次にすること: secrets/ の外の出力先のフォルダを渡して、もう一度依頼する。');
    process.exit(2);
  }
  let results;
  try {
    results = compareOutputs(srcDir, outDir);
  } catch (e) {
    console.error(`理由: ファイルを読めない(${e.path || e.message})。`);
    console.error('ユーザーが次にすること: このパスのファイルがあるかと、読む権限を確かめてから、もう一度実行する。');
    process.exit(2);
  }
  const differ = results.filter((r) => r.state === '違う');
  if (differ.length > 0 && !overwrite) {
    console.log(JSON.stringify({ overwrite: differ.map((r) => r.target), results }, null, 2));
    process.exit(1);
  }
  for (const r of filesToWrite(results, overwrite)) {
    try {
      placeOutput(path.join(srcDir, r.file), r.target);
    } catch (e) {
      console.error(`理由: ${r.target} を書けない(${e.code || e.message})。`);
      console.error('ユーザーが次にすること: 出力先のフォルダの権限を確かめてから、もう一度実行する。');
      process.exit(2);
    }
  }
  console.log(JSON.stringify(results, null, 2));
}
