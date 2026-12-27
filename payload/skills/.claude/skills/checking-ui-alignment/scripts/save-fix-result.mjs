#!/usr/bin/env node
// 目的: fixing-ui-alignment の結果の行の文から、直したファイルがあるかと、選んだ線の番号と案を取り出し、JSON に書く
// 引数: --tmp "<一時フォルダ>" --number "<依頼の番号>" --files "<「直したファイル: 」の後ろの文>" --lines "<「選んだ線: 」の後ろの文>"
// 読むもの: <一時フォルダ>/直しの依頼.json、references/直しの結果.schema.json
// 書くもの: <一時フォルダ>/直しの結果-<依頼の番号>.json
// 終了コード: 0 は書いた。2 は、引数の誤りか、文が決めた形でない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import path from 'node:path';
import { TempError, isMain, parseArgs, readChecked, runMain, writeChecked } from './temp-json.mjs';

const NEXT = 'fixing-ui-alignment の結果の行が出たかを確かめてから、もう一度依頼する';

export function resultOf(files, lines) {
  if (!files?.trim() || !lines?.trim()) throw new TempError('直しの結果の行の「直したファイル: 」か「選んだ線: 」の後ろに、文がない', NEXT);
  const picked = lines.trim() === 'なし' ? [] : lines.trim().split('、').map((x) => {
    // 「5 は案 2」の形だけを受け、番号と案の番号を取り出す
    const m = /^(\d+) は案 (\d+)$/.exec(x);
    if (!m) throw new TempError(`直しの結果の選んだ線「${x}」が、「<番号> は案 <案の番号>」の形でない`, NEXT);
    return { 番号: Number(m[1]), 案: Number(m[2]) };
  });
  return { 直したファイルがある: files.trim() !== 'なし', 選んだ線: picked };
}

function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/save-fix-result.mjs --tmp "<一時フォルダ>" --number "<依頼の番号>" --files "<文>" --lines "<文>"', ['tmp', 'number', 'files', 'lines']);
  const number = Number(a.number[0]);
  if (!readChecked('直しの依頼', path.join(a.tmp, '直しの依頼.json')).依頼.some((x) => x.番号 === number)) throw new TempError(`依頼の番号「${a.number[0]}」が、直しの依頼.json にない`);
  writeChecked('直しの結果', path.join(a.tmp, `直しの結果-${number}.json`), resultOf(a.files[0], a.lines[0]));
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
