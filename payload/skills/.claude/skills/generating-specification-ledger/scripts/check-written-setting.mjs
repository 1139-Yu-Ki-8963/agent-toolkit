#!/usr/bin/env node
// 目的: 仕様管理のフォルダに書いた文書の読み方の設定.json が、一時フォルダの中のファイルと同じ中身であることを確かめる
// 引数: "<一時フォルダのパス>" "<仕様管理のフォルダ>"
// 読むもの: <一時フォルダのパス>/文書の読み方の設定.json、<仕様管理のフォルダ>/文書の読み方の設定.json
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は同じ中身(一時フォルダにファイルがないときは、書く設定がないので 0)。1 は違う中身か読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, guard, isMain } from './ledger-db.mjs';

const NAME = '文書の読み方の設定.json';

function main() {
  const [tmp, ledger, ...rest] = process.argv.slice(2);
  if (!tmp || !ledger || rest.length > 0) throw new LedgerError(2, '書いた設定を確かめるスクリプトの引数が、一時フォルダと仕様管理のフォルダの 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/check-written-setting.mjs" "<一時フォルダのパス>" "<仕様管理のフォルダ>" の形で、もう一度実行する');
  const source = path.join(tmp, NAME);
  if (!fs.existsSync(source)) return;
  const target = path.join(ledger, NAME);
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== fs.readFileSync(source, 'utf8')) {
    throw new LedgerError(1, `${target} が、書く中身と違う`, '仕様管理のフォルダの権限を確かめてから、もう一度実行する');
  }
}
if (isMain(import.meta.url)) guard(main);
