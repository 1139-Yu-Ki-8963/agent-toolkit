#!/usr/bin/env node
// 目的: DB の道で、測る設定 measure.json を書き、点検のテスト「ふだんの 1 行を読む」を実行して、画面に出る子の表のふだんの 1 行と列の一覧を kit-rows.json に書かせる。テストの失敗が、記入の事実が画面の行と合わない失敗のときは、調べて合わせるに回す。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ> の target.json(measure-breaks.js --config-from が読む)と db-run.json(cwd と normalRow のコマンド)
// 書くもの: <一時フォルダ>/measure.json(measure-breaks.js が書く)、<一時フォルダ>/kit-rows.json(点検のテストが書く)。標準出力は、終了コード 4 のときだけ「回す: 調べて合わせる」と「理由: <テストの失敗の 1 行目>」の 2 行、終了コード 5 のときだけ「聞く: 画面を開く利用者」と「理由: <テストの失敗の 1 行目>」の 2 行
// 終了コード: 0 は正常、4 は調べて合わせるに回す、5 は画面を開く利用者で画面を開けないので利用者を聞く、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)か呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const USAGE = '使い方: node read-normal-row.js --tmp <一時フォルダ>\n';
// 記入(kit-db.json の login、parent、child)の事実が画面の行と合わないときに、テストが出す失敗の語。この語を持つ失敗は、アプリの作りの違いなので、調べて合わせるサブエージェントが記入を書き直す。
const ROUTE_WORDS = ['ログインした人の値を引く', '子の行が結ぶ親の行が 1 行でない', 'ふだんの 1 行が結ぶ親の行を決められない', 'ふだんの 1 行を作れない'];
// 画面を開く利用者で画面を開けなかったときに、点検のテストの初めの確かめ(worst-case-lib.ts の assertScreenUsable)が出す失敗の語。
const NOT_OPENED = '画面を開く利用者で画面を開けない';
const NEXT = 'ユーザーが次にすること: 理由の行が挙げた事実を、準備の一式の準備情報(info/準備情報.json。前の形のときは、リファレンス references/調べて合わせる.md の「古い方法」の章の表のパス)と、テスト用の DB の表の定義と初めのデータで確かめてから、もう一度実行する。ブラウザの起動か、準備の一式の設定による secrets/ の .env のファイルの読み込みが止められたときは、サンドボックスの外で実行する';

// db-run.json のコマンドは「名前="値" … npm run e2e -- …」の形の 1 行なので、頭の環境変数の組と、npm に渡す引数に分ける(シェルに渡さずに実行するため)。
function parseCommand(line) {
  const env = {};
  let rest = String(line).trim();
  for (let m; (m = /^([A-Z_][A-Z0-9_]*)="([^"]*)"\s+/.exec(rest)); rest = rest.slice(m[0].length)) env[m[1]] = m[2];
  const args = rest.split(/\s+/).filter(Boolean);
  if (args[0] !== 'npm') throw new Error('db-run.json の normalRow が npm のコマンドでない');
  return { env, args: args.slice(1) };
}

// npm を、シェルを通さずに、node と同じ場所の npm-cli.js で実行する(Windows の npm.cmd はシェルなしで実行できないため)。見つからないときは npm の名前で実行する。
function npmCommand() {
  const dir = path.dirname(process.execPath);
  for (const p of [path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')]) if (fs.existsSync(p)) return [process.execPath, [p]];
  return ['npm', []];
}

// テストの出力から、失敗の 1 行目を取る。Error の行がないときは、最後の空でない行にする。
function failureLine(text) {
  const lines = String(text).split('\n').map(l => l.trim()).filter(Boolean);
  return lines.find(l => /Error:|失敗|止まる/.test(l)) || lines[lines.length - 1] || '出力なし';
}

function main(argv) {
  if (argv.length !== 2 || argv[0] !== '--tmp') { process.stderr.write(USAGE); return 2; }
  const tmp = path.resolve(argv[1]);
  const stop = (reason, next) => { process.stderr.write('理由: ' + reason + '\n' + (next || 'ユーザーが次にすること: 理由の行が挙げたことを確かめてから、もう一度実行する') + '\n'); return 2; };
  const c = spawnSync(process.execPath, [path.join(__dirname, 'measure-breaks.js'), '--config-from', path.join(tmp, 'target.json')], { encoding: 'utf8' });
  if (c.status !== 0) return stop('測る設定を書けない(' + (c.stderr.split('\n')[0] || '終了コード ' + c.status) + ')');
  let run, cmd;
  try {
    run = JSON.parse(fs.readFileSync(path.join(tmp, 'db-run.json'), 'utf8'));
    cmd = parseCommand(run.normalRow);
  } catch (e) { return stop('ふだんの 1 行を読むテストのコマンドを読めない(' + e.message + ')'); }
  const [bin, pre] = npmCommand();
  const r = spawnSync(bin, pre.concat(cmd.args), { cwd: run.cwd, env: Object.assign({}, process.env, cmd.env), encoding: 'utf8' });
  if (r.status === 0) return 0;
  const out = (r.stdout || '') + '\n' + (r.stderr || '') + (r.error ? '\n' + r.error.message : '');
  // 調べて合わせるサブエージェントが原因を読めるよう、テストの出力の終わりを標準エラーに残す。
  process.stderr.write(out.split('\n').filter(Boolean).slice(-20).map(l => '| ' + l).join('\n') + '\n');
  const opened = out.split('\n').map(l => l.trim()).find(l => l.includes(NOT_OPENED));
  if (opened) { process.stdout.write('聞く: 画面を開く利用者\n理由: ' + opened.replace(/^.*?Error:\s*/, '') + '\n'); return 5; }
  const routed = out.split('\n').map(l => l.trim()).find(l => ROUTE_WORDS.some(w => l.includes(w)));
  if (routed) { process.stdout.write('回す: 調べて合わせる\n理由: ' + routed + '\n'); return 4; }
  return stop('ふだんの 1 行を読むテストが失敗した(' + failureLine(out) + ')', NEXT);
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { parseCommand, failureLine, ROUTE_WORDS, NOT_OPENED };
