#!/usr/bin/env node
// 目的: 出力先に書いた検査結果の JSON と HTML が、一時フォルダの result.json と、そこから作る HTML と同じ中身で、JSON が形のファイルに合うかを確かめる
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/result.json、<出力先>/アクセシビリティの検査結果.json、<出力先>/アクセシビリティの検査結果.html、assets/検査結果の雛形.html、assets/skill-output.css、assets/skill-output-theme.js、references/検査の入力.schema.json、references/アクセシビリティの検査結果.schema.json
// 書くもの: なし
// 終了コード: 0 は 2 ファイルとも同じ中身。1 は、ファイルがないか、中身が違う。2 は呼び出しの誤りか、JSON を読めないか、形に合わない(0 でないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TempError, parseTmpArgs, readChecked, runMain } from './temp-json.mjs';
import { readAssets, renderHtml } from './write-outputs.mjs';

function main() {
  const { tmp } = parseTmpArgs(process.argv.slice(2), 'node scripts/check-written.mjs --tmp "<一時フォルダ>"');
  const inputs = readChecked('検査の入力', path.join(tmp, 'inputs.json'));
  const source = path.join(tmp, 'result.json');
  const result = readChecked('アクセシビリティの検査結果', source);
  const wanted = [
    ['書いた JSON の中身', inputs.結果のJSON, fs.readFileSync(source, 'utf8')],
    ['書いた HTML の中身', inputs.結果のHTML, renderHtml(result, readAssets())],
  ];
  for (const [name, file, text] of wanted) {
    if (!fs.existsSync(file)) throw new TempError(`${name}: ${file} がない`, '出力先のファイルを消すほかの処理がないかを確かめてから、もう一度依頼する', 1);
    if (fs.readFileSync(file, 'utf8') !== text) throw new TempError(`${name}: ${file} の中身が、この回の検査結果と違う`, '出力先に書くほかの処理がないかを確かめてから、もう一度依頼する', 1);
  }
  readChecked('アクセシビリティの検査結果', inputs.結果のJSON);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main);
