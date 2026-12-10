#!/usr/bin/env node
// 目的: 書く中身のファイルと、書く先のパスの中身を比べ、「なし」「同じ」「違う」のどれかを 1 行で出す。
// 引数: <書く中身のファイル> <書く先のパス>
// 読むもの: <書く中身のファイル>、<書く先のパス>
// 書くもの: なし(標準出力に「なし」「同じ」「違う」の 1 行)
// 終了コード: 0 は正常、2 は呼び出しの誤り
// 使い方: node compare-files.js <書く中身のファイル> <書く先のパス>
// 出力: 書く先がないとき「なし」、バイト列が同じとき「同じ」、違うとき「違う」(標準出力に 1 行)。
// 終了コード: 0 は正常、2 は呼び出しの誤り(引数の数の誤りは「使い方:」、書く中身のファイルを読めないこと、書く先がファイルでないことは「失敗:」を標準エラーに出す)。
'use strict';
const fs = require('fs');

const USAGE = '使い方: node compare-files.js <書く中身のファイル> <書く先のパス>\n';

function compare(contentPath, destPath) {
  const content = fs.readFileSync(contentPath);
  let st;
  try { st = fs.statSync(destPath); } catch (e) { if (e.code === 'ENOENT') return 'なし'; throw e; }
  if (!st.isFile()) throw new Error('書く先がファイルでない: ' + destPath + '。書く先のパスを、ファイルのパスに直してください。');
  return content.equals(fs.readFileSync(destPath)) ? '同じ' : '違う';
}

function main(argv) {
  if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
  try { process.stdout.write(compare(argv[0], argv[1]) + '\n'); return 0; }
  catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { compare };
