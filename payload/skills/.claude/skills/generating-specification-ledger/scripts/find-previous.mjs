#!/usr/bin/env node
// 目的: 出力先のフォルダの下の、日時のフォルダのうち、仕様のトレーサビリティを持ついちばん新しいものを前の仕様のトレーサビリティのフォルダとして探し、4 つの JSON を形のファイルで確かめる
// 引数: "<出力先のフォルダ>"
// 読むもの: <出力先のフォルダ>/<日時>/ の 記載の一覧.json、つながり.json、承認の記録.json、文書の読み方の設定.json
// 書くもの: なし(標準出力に JSON {"前のフォルダ": <パスか null>} を出す)
// 終了コード: 0 は探せた(前の仕様のトレーサビリティがないときも 0)。1 は前の仕様のトレーサビリティの JSON が形に外れる。2 は引数の誤り
import { fail, latestFolder, loadPrevious } from './ledger-lib.mjs';

if (process.argv.length !== 3) fail('引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/find-previous.mjs" "<出力先のフォルダ>" の形で実行する', 2);
const dir = latestFolder(process.argv[2]);
if (dir) loadPrevious(dir);
console.log(JSON.stringify({ 前のフォルダ: dir }));
