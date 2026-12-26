#!/usr/bin/env node
// 目的: 一時フォルダの confirmed-input.json の点検の道(ブラウザ側、DB、API のどれか)を、標準出力に 1 行で出し、step が点検の道で行き先を分けられるようにする。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ>/confirmed-input.json
// 書くもの: なし(標準出力に点検の道の 1 行)
// 終了コード: 0 は正常、2 は中止(読めないか、点検の道が 3 つのどれでもない。標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)か呼び出しの誤り(標準エラーに「使い方:」)
'use strict';
const fs = require('fs');
const path = require('path');

const USAGE = '使い方: node read-route.js --tmp <一時フォルダ>\n';
const ROUTES = ['ブラウザ側', 'DB', 'API'];

function readRoute(tmp) {
  const file = path.join(tmp, 'confirmed-input.json');
  let input;
  try { input = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(file.split(path.sep).join('/') + ' を読めない(' + String(e.message).split('\n')[0] + ')'); }
  const route = input['点検の道'];
  if (!ROUTES.includes(route)) throw new Error('confirmed-input.json の点検の道が「ブラウザ側」「DB」「API」のどれでもない(' + JSON.stringify(route) + ')');
  return route;
}

function main(argv) {
  const ti = argv.indexOf('--tmp');
  if (argv.length !== 2 || ti !== 0 || !argv[1]) { process.stderr.write(USAGE); return 2; }
  try { process.stdout.write(readRoute(argv[1]) + '\n'); return 0; }
  catch (e) {
    process.stderr.write('理由: 点検の道を読めない(' + e.message + ')。\nユーザーが次にすること: 一時フォルダが消されていないかを確かめてから、もう一度実行する。\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { readRoute };
