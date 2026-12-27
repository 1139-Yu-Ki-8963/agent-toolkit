#!/usr/bin/env node
// 目的: 調べた画面ごとの、ずれ、決めてほしい線、参考の件数と、レポートと一覧のパスを、チャットに出す形で標準出力に出す
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/調べる範囲.json、<一時フォルダ>/書いたファイルの記録.json
// 書くもの: なし
// 終了コード: 0 は出した。6 は出し、終わり方が「修正まで」で、選べる指摘が 1 件以上ある。2 は呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import path from 'node:path';
import { isMain, parseArgs, readChecked, runMain } from './temp-json.mjs';

// root は作業フォルダ。パスは、作業フォルダからの相対パスで出す
export function summary(record, root) {
  const rel = (file) => path.relative(root, file).split(path.sep).join('/');
  const same = (s) => (s === '変更なし' ? '(変更なし)' : '');
  return ['**画面の整列のずれ**', ...record.画面.flatMap((s) => ['', `**${s.パス}**`, `- 件数: ずれ ${s.ずれ} 件、決めてほしい線 ${s.決めてほしい線} 件、参考 ${s.参考} 件`, `- 整列のレポート: ${rel(s.レポート)}${same(s.レポートの状態)}`, `- 整列の指摘の一覧: ${rel(s.一覧)}${same(s.一覧の状態)}`]), ...record.調べなかった画面.flatMap((s) => ['', `**${s.パス}**`, `- 調べていない理由: ${s.理由}`])].join('\n');
}

function main() {
  const { tmp } = parseArgs(process.argv.slice(2), 'node scripts/show-summary.mjs --tmp "<一時フォルダ>"', ['tmp']);
  const scope = readChecked('調べる範囲', path.join(tmp, '調べる範囲.json'));
  const record = readChecked('書いたファイルの記録', path.join(tmp, '書いたファイルの記録.json'));
  console.log(summary(record, scope.作業フォルダ));
  return scope.終わり方 === '修正まで' && record.画面.some((s) => s.選べる指摘 > 0) ? 6 : 0;
}

if (isMain(import.meta.url)) runMain(main);
