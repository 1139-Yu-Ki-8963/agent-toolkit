#!/usr/bin/env node
// 目的: 対象のファイルを読んだあとに、点検用のデータを書くフォルダ(書く先のパス)を聞くかを決め、聞かないときと、聞いた答えを受けたときに、確定した入力 confirmed-input.json を書かせて、その中身を標準出力に出す。
// 引数: --question --tmp <一時フォルダ> か、--answer <回答> --tmp <一時フォルダ>
// 読むもの: <一時フォルダ> の confirmed-request.json と target.json(texts-for-user.js が読む)、--answer のときは place-question.json
// 書くもの: <一時フォルダ> の place-question.json と confirmed-input.json(texts-for-user.js の place-question と place-answer が書く)
// 終了コード: 0 は confirmed-input.json を書いた(標準出力にその中身)、5 は書く先のパスを聞く(標準出力に質問の文)、2 は中止か呼び出しの誤り(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const TEXTS = path.join(__dirname, 'texts-for-user.js');
const USAGE = '使い方: node confirm-write-to.js --question --tmp <一時フォルダ> | --answer <回答> --tmp <一時フォルダ>\n';

// 中止の理由とユーザーが次にすることを、全スキル共通の決まりの中止の表示に写せる 2 行で、標準エラーに出すため。
function stop(reason, next) { process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n'); }

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--question') a.mode = 'question';
    else if (argv[i] === '--answer') { a.mode = 'answer'; a.answer = argv[++i]; }
    else if (argv[i] === '--tmp') a.tmp = argv[++i];
    else return null;
  }
  if (!a.mode || !a.tmp || (a.mode === 'answer' && a.answer === undefined)) return null;
  return a;
}

function texts(kind, tmp, rest) {
  return spawnSync(process.execPath, [TEXTS, kind, '--tmp', tmp].concat(rest || []), { encoding: 'utf8' });
}
function firstLine(s) { return (String(s || '').split('\n').find(l => l.trim()) || '').trim(); }

// 回答の「候補 <番号>」を、place-question.json の候補の語に直す。候補の番号でない回答は、自分で入れたパスとしてそのまま返す。
function answerWord(tmp, answer) {
  // 全角の数字でも候補の番号を読めるようにするため。
  const m = /^\s*候補\s*([0-9０-９]+)/.exec(answer);
  if (!m) return { word: answer.trim() };
  // 全角の数字の答えも、番号として読むため。
  const n = Number(m[1].replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));
  let doc;
  try { doc = JSON.parse(fs.readFileSync(path.join(tmp, 'place-question.json'), 'utf8')); } catch (e) { return { error: 'place-question.json を読めない(' + e.message + ')' }; }
  const words = (doc.items && doc.items[0] && doc.items[0].words) || [];
  if (n < 1 || n > words.length) return { error: '回答の候補 ' + n + ' が、質問の候補にない' };
  return { word: words[n - 1] };
}

// 確定した入力を書かせ、その中身を標準出力に出す。
function writeInput(tmp, rest) {
  const r = texts('place-answer', tmp, rest);
  if (r.status !== 0) { stop('確定した入力を作れない(' + firstLine(r.stderr) + ')', '標準エラーの理由を確かめてから、もう一度実行する。'); return 2; }
  try { process.stdout.write(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8')); } catch (e) {
    stop('確定した入力を作れない(confirmed-input.json を読めない(' + e.message + '))', '一時フォルダに書けるかを確かめてから、もう一度実行する。');
    return 2;
  }
  return 0;
}

function main(argv) {
  const a = parseArgs(argv);
  if (!a) { stop('書く先のパスを決められない(引数の形が違う)', 'step の引数の形を確かめてから、もう一度実行する。'); process.stderr.write(USAGE); return 2; }
  if (a.mode === 'question') {
    const q = texts('place-question', a.tmp);
    if (q.status !== 0) { stop('書く先のパスを聞く質問の文を作れない(' + firstLine(q.stderr) + ')', '標準エラーの理由を確かめてから、もう一度実行する。'); return 2; }
    // 質問の文が空のときは、書く先のパスが依頼の文にあるか、スクリプトが決められたので、聞かずに確定した入力を作る。
    if (q.stdout.trim() === '') return writeInput(a.tmp, []);
    process.stdout.write(q.stdout);
    return 5;
  }
  const w = answerWord(a.tmp, a.answer);
  if (w.error) { stop('書く先のパスの答えを読めない(' + w.error + ')', '書く先のパスの質問に、候補の番号か、フォルダのパスで答え直して、もう一度実行する。'); return 2; }
  return writeInput(a.tmp, ['--answer', w.word]);
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { answerWord };
