#!/usr/bin/env node
// 目的: ファイルのバイトの sha256 を 16 進で出す。デジタル庁デザインシステムの ZIP のファイルが、雛形の元の ZIP と同じかを、ネットワークを使わずに比べるために使う
// 引数: "<ファイルのパス>"
// 読むもの: 引数のファイル
// 書くもの: 標準出力に sha256 の 16 進の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は sha256 を出した。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import crypto from 'node:crypto';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) stop('ファイルのパスが渡されていない。', 'node scripts/hash-file.mjs "<ファイルのパス>" の形で、もう一度実行する。');
let buf;
try {
  buf = fs.readFileSync(args[0]);
} catch (e) {
  stop(`ZIP のファイル ${args[0]} を読めない(${e.code ?? e.message})。`, 'ZIP のファイルの場所と権限を確かめてから、もう一度依頼する。');
}
// 雛形の `## Sources` の version は、ZIP のバイトの sha256 の 16 進の小文字なので、同じ形で出す。
console.log(crypto.createHash('sha256').update(buf).digest('hex'));
