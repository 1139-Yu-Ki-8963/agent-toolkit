#!/usr/bin/env node
// 目的: AI が書いた対象の問いの答え target-answers.json を、read-target.js --decide で確かめて点検の道を決めた target.json を書かせ、結果を終了コードで返す。
// 引数: --tmp <一時フォルダ> [--root <作業フォルダ>]
// 読むもの: <一時フォルダ> の target-scan.json、target-questions.json、target-answers.json、target-fix.json と、対象のファイルと準備の一式(read-target.js --decide が読む)
// 書くもの: <一時フォルダ>/target.json(read-target.js --decide が書く)
// 終了コード: 0 は target.json を書いた(標準出力にその中身)、1 は直せる外れ(標準出力に「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、7 は調べて合わせるに回す(標準出力に「回す: 調べて合わせる」と「理由:」の行)、6 は答えに「決まらない」がある、2 は中止か呼び出しの誤り(6 と 2 は、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const READ_TARGET = path.join(__dirname, 'read-target.js');
const USAGE = '使い方: node decide-target.js --tmp <一時フォルダ> [--root <作業フォルダ>]\n';

// 中止の理由とユーザーが次にすることを、全スキル共通の決まりの中止の表示に写せる 2 行で、標準エラーに出すため。
function stop(reason, next) { process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n'); }

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tmp') a.tmp = argv[++i];
    else if (argv[i] === '--root') a.root = argv[++i];
    else return null;
  }
  return a.tmp ? a : null;
}

function main(argv) {
  const a = parseArgs(argv);
  if (!a) { stop('点検の道を決められない(引数が --tmp <一時フォルダ> の形でない)', 'step の引数の形を確かめてから、もう一度実行する。'); process.stderr.write(USAGE); return 2; }
  const args = [READ_TARGET, '--decide', '--tmp', a.tmp].concat(a.root ? ['--root', a.root] : []);
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  const out = r.stdout || '', err = r.stderr || '';
  // read-target.js --decide は、直せる外れと、2 回直しても外れたときと、調べて合わせるへの回しを、終了コード 0 と頭の語の行で返す。行の頭の語で、終了コードを分け直すため。
  if (r.status === 0) {
    // read-target.js の結果の種類を、行の頭の語で見分けて、行き先ごとの終了コードにするため。
    if (/^回す: /m.test(out)) { process.stdout.write(out); return 7; }
    if (/^(外れ|進展なし): /m.test(out)) { process.stdout.write(out); return 1; }
    let target;
    try { target = fs.readFileSync(path.join(a.tmp, 'target.json'), 'utf8'); } catch (e) {
      stop('点検の道を決められない(target.json を読めない(' + e.message + '))', '一時フォルダに書けるかを確かめてから、もう一度実行する。');
      return 2;
    }
    process.stdout.write(target);
    return 0;
  }
  if (r.status === 6) {
    // 決まらない答えの行を、中止の理由にするため。
    const line = (out.split('\n').find(l => l.startsWith('決まらない: ')) || '決まらない: 対象の問いの答え').trim();
    stop(line, 'その行が挙げた答えを、対象のファイルと references/問いの例.md で確かめて、書き直してから、もう一度実行する。');
    return 6;
  }
  // read-target.js が中止の 2 行を標準エラーに出したときは、そのまま写す。出していないときは、標準エラーの 1 行目を理由に添える。
  if (/^理由: /m.test(err)) { process.stderr.write(err); return 2; }
  const first = (err.split('\n').find(l => l.trim()) || '終了コード ' + r.status).trim();
  stop('点検の道を決められない(' + first + ')', '標準エラーの理由を確かめてから、もう一度実行する。');
  return 2;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main };
