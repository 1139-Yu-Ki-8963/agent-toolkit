#!/usr/bin/env node
// 目的: 表示する値の一覧 items-list.md の全文を標準出力に出し、型ごとの決まった値で点検用の値の JSON values.json を make-values.js に書かせる。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ> の items-list.md と items.json
// 書くもの: <一時フォルダ>/values.json(make-values.js が書く)。標準出力は items-list.md の全文
// 終了コード: 0 は正常、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)か呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const USAGE = '使い方: node list-items-and-make-values.js --tmp <一時フォルダ>\n理由: list-items-and-make-values.js の引数の形が違う。\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n';

function main(argv) {
  if (argv.length !== 2 || argv[0] !== '--tmp') { process.stderr.write(USAGE); return 2; }
  const tmp = path.resolve(argv[1]);
  const listFile = path.join(tmp, 'items-list.md');
  let list;
  try { list = fs.readFileSync(listFile, 'utf8'); }
  catch (e) { process.stderr.write('理由: ' + listFile + ' を読めない\nユーザーが次にすること: OS の一時フォルダを読めるかを確かめてから、もう一度実行する\n'); return 2; }
  const r = spawnSync(process.execPath, [path.join(__dirname, 'make-values.js'), path.join(tmp, 'items.json'), path.join(tmp, 'values.json')], { encoding: 'utf8' });
  if (r.status !== 0) { process.stderr.write('理由: 点検用の値を作れない(' + (r.stderr.split('\n')[0] || '終了コード ' + r.status) + ')\nユーザーが次にすること: 理由の行が挙げたことを確かめてから、もう一度実行する\n'); return 2; }
  process.stdout.write(list.endsWith('\n') ? list : list + '\n');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main };
