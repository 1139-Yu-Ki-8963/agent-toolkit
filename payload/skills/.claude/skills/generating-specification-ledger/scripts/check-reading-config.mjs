#!/usr/bin/env node
// 目的: 文書の読み方の設定が、文書に当たるかを確かめる(番号の書き方と上流の番号の書き方が正規表現として読めて捕獲グループを 1 つ持ち、実際の記載に当たり、根拠の引用が文書のその行にあり、書き方が根拠の引用に当たる)
// 引数: "<文書の読み方の設定.json>"
// 読むもの: 設定の JSON と、設定の「文書」が指す文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ ledger-cfg-(根拠の確かめのために設定を写す。終わる前に消す。外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は使える。1 は外れがある。2 は引数の誤り
import { checkReadingConfig, checkShape, fail, readJson } from './ledger-lib.mjs';

if (process.argv.length !== 3) fail('引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/check-reading-config.mjs" "<文書の読み方の設定.json>" の形で実行する', 2);
checkShape('文書の読み方の設定', process.argv[2]);
const errs = checkReadingConfig(readJson(process.argv[2], '文書の読み方の設定'));
if (errs.length) fail(`文書の読み方の設定が文書に当たらない(${errs.join(' / ')})`, '外れの行を直して設定を書き直してから、もう一度実行する', 1);
