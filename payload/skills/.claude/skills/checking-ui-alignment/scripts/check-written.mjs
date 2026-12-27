#!/usr/bin/env node
// 目的: 出力先に書いた一覧とレポートが、この回に組み立てた中身と同じで、一覧と、直さないと決めたずれの一覧(あるとき)が形のファイルに合うかを確かめる
// 引数: --tmp "<一時フォルダ>" [--recheck yes](調べ直しの結果を確かめるときに付ける)
// 読むもの: <一時フォルダ>/書いたファイルの記録.json(--recheck yes のときは、調べ直しの記録.json)、記録が指す一覧とレポート、<一時フォルダ>/調べる範囲.json、<作業フォルダ>/ui-check-results/直さないと決めたずれの一覧.json(あるとき)、references/整列の指摘の一覧.schema.json
// 書くもの: なし
// 終了コード: 0 は同じ。1 は、ファイルがないか、中身が違うか、形に合わない。2 は呼び出しの誤り(0 のほかは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { TempError, checkForm, isMain, parseArgs, readChecked, runMain, sha256 } from './temp-json.mjs';

const NEXT = '出力先に書くほかの処理がないかを確かめてから、もう一度依頼する';

export function checkWritten(record) {
  for (const s of record.画面) {
    for (const [file, hash] of [[s.一覧, s.一覧のハッシュ], [s.レポート, s.レポートのハッシュ]]) {
      if (!fs.existsSync(file)) throw new TempError(`${file} がない`, NEXT, 1);
      if (sha256(fs.readFileSync(file, 'utf8')) !== hash) throw new TempError(`${file} の中身が、この回に書いた中身と違う`, NEXT, 1);
    }
    const wrong = checkForm('整列の指摘の一覧', s.一覧);
    if (wrong.length > 0) throw new TempError(`${s.一覧} が形に合わない(${wrong.slice(0, 3).join('、')})`, NEXT, 1);
  }
}

function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/check-written.mjs --tmp "<一時フォルダ>" [--recheck yes]', ['tmp', 'recheck']);
  const name = a.recheck[0] === 'yes' ? '調べ直しの記録' : '書いたファイルの記録';
  checkWritten(readChecked(name, path.join(a.tmp, `${name}.json`)));
  const skipped = path.join(readChecked('調べる範囲', path.join(a.tmp, '調べる範囲.json')).作業フォルダ, 'ui-check-results', '直さないと決めたずれの一覧.json');
  const wrong = fs.existsSync(skipped) ? checkForm('直さないと決めたずれの一覧', skipped) : [];
  if (wrong.length > 0) throw new TempError(`${skipped} が形に合わない(${wrong.slice(0, 3).join('、')})`, NEXT, 1);
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
