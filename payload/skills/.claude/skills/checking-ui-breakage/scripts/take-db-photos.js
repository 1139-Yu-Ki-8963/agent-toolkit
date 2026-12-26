#!/usr/bin/env node
// 目的: 点検の道が「DB」のときに、一時フォルダの db-run.json の photos のコマンド(赤い枠を撮るテスト)を、db-run.json の cwd のフォルダで実行し、テスト用の DB に点検用の行を入れて撮らせ、photos.json を一時フォルダに書かせ、入れた行を消させる。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ>/db-run.json(cwd と photos)
// 書くもの: なし(実行したテストが、一時フォルダの photos/ と photos.json を書く)。テストの出力は、そのまま標準出力と標準エラーに写す
// 終了コード: 0 はテストが通った、2 は中止(テストが失敗したか、db-run.json を読めない。標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)か呼び出しの誤り(標準エラーに「使い方:」)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const USAGE = '使い方: node take-db-photos.js --tmp <一時フォルダ>\n';
const FAIL_NEXT = '失敗が「頭が WC の行が」のときは、テスト用の DB に残った、頭が `WC` の行を消し、「入れる前とあとで件数が違う」のときは、テスト用の DB に、頭が `WC` の行が残っていないかを確かめて消し、ほかの失敗のときは、テスト用の DB が動いているかを確かめてから、もう一度実行する。ブラウザの起動か、準備の一式の設定による `secrets/` の `.env` のファイルの読み込みが止められたときは、ユーザーが自分のターミナルで同じコマンドを実行する。';

// db-run.json のコマンドは、先頭に「名前="値"」の環境変数を並べ、そのあとにコマンドと引数を空白で区切った 1 行なので、二重引用符の中の空白を区切りにせずに分ける。
function tokenize(line) {
  const out = [];
  let cur = null, quoted = false;
  for (const ch of line) {
    if (ch === '"') { quoted = !quoted; cur = cur === null ? '' : cur; continue; }
    // 引用符の中の空白では、引数を分けないため。
    if (!quoted && /\s/.test(ch)) { if (cur !== null) { out.push(cur); cur = null; } continue; }
    cur = (cur === null ? '' : cur) + ch;
  }
  if (quoted) throw new Error('コマンドの二重引用符が閉じていない: ' + line);
  if (cur !== null) out.push(cur);
  return out;
}

// 先頭の「名前=値」の語を環境変数に分け、残りをコマンドと引数にする。
function parseCommand(line) {
  const words = tokenize(line);
  const env = {};
  // コマンドの前に書かれた環境変数を、引数と分けて渡すため。
  while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) { const w = words.shift(); const i = w.indexOf('='); env[w.slice(0, i)] = w.slice(i + 1); }
  if (!words.length) throw new Error('コマンドがない: ' + line);
  return { env, cmd: words[0], args: words.slice(1) };
}

// テストの失敗の 1 行目を、標準エラーか標準出力の、失敗を言う最初の行から取る。
function firstFailure(stdout, stderr) {
  const lines = (stderr + '\n' + stdout).split('\n').map(l => l.trim()).filter(Boolean);
  return lines.find(l => /Error|失敗|頭が WC|件数が違う|✘|failed/i.test(l)) || lines[0] || '出力なし';
}

function main(argv) {
  if (argv.length !== 2 || argv[0] !== '--tmp' || !argv[1]) { process.stderr.write(USAGE); return 2; }
  const stop = (reason, next) => { process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n'); return 2; };
  let run, command;
  try {
    run = JSON.parse(fs.readFileSync(path.join(argv[1], 'db-run.json'), 'utf8'));
    if (!run.cwd || !run.photos) throw new Error('cwd か photos がない');
    command = parseCommand(run.photos);
  } catch (e) {
    return stop('赤い枠を撮るテストのコマンドを読めない(' + String(e.message).split('\n')[0] + ')。', '一時フォルダの db-run.json が消されていないかを確かめてから、もう一度実行する。');
  }
  // Windows の npm は npm.cmd で、シェルを通さずに起動できないので、node の横の npm-cli.js を node で実行する。
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const [cmd, args] = process.platform === 'win32' && command.cmd === 'npm' && fs.existsSync(cli) ? [process.execPath, [cli, ...command.args]] : [command.cmd, command.args];
  const r = spawnSync(cmd, args, { cwd: run.cwd, env: Object.assign({}, process.env, command.env), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.error || r.status !== 0) {
    const first = r.error ? String(r.error.message).split('\n')[0] : firstFailure(r.stdout || '', r.stderr || '');
    return stop('赤い枠を撮るテストが失敗した(' + first + ')。', FAIL_NEXT);
  }
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { tokenize, parseCommand, firstFailure };
