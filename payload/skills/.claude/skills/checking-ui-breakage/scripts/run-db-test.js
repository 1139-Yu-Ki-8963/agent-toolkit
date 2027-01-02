#!/usr/bin/env node
// 目的: db-run.json のコマンド(点検のテスト)を、シェルを通さずに cwd のフォルダで実行する。--step photos は赤い枠を撮るテストを、--step normal-row は、測る設定 measure.json を書いてから「ふだんの 1 行を読む」テストを実行する。measure-screen.js もコマンドの分け方と npm の起動をここから読む。
// 引数: --step <photos か normal-row> --tmp <一時フォルダ>
// 読むもの: <一時フォルダ>/db-run.json(cwd と photos か normalRow)。normal-row は <一時フォルダ>/target.json(measure-breaks.js --config-from が読む)
// 書くもの: photos は、なし(実行したテストが photos/ と photos.json を書き、出力はそのまま写す)。normal-row は <一時フォルダ>/measure.json(measure-breaks.js が書く)と kit-rows.json(テストが書く)。標準出力は終了コード 7 のときだけ「回す: 調べて合わせる」と「理由: <失敗の 1 行目>」
// 終了コード: 0 はテストが通った、7 は調べて合わせるに回す(normal-row)、127 は前提ツールがない(photos。本文の step 1-2 が、入れてよいかを 1 回だけ聞く)、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)か呼び出しの誤り(「使い方:」)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const USAGE = '使い方: node run-db-test.js --step <photos か normal-row> --tmp <一時フォルダ>\n';
// 記入(kit-db.json の login、parent、child)の事実が画面の行と合わないときに、テストが出す失敗の語。この語を持つ失敗は、アプリの作りの違いなので、調べて合わせるサブエージェントが記入を書き直す。
const ROUTE_WORDS = ['ログインした人の値を引く', '子の行が結ぶ親の行が 1 行でない', 'ふだんの 1 行が結ぶ親の行を決められない', 'ふだんの 1 行を作れない'];
// 合否と止まる文は、下の SQL が決める。このファイルは 1 本だけを別のフォルダに写しても動くように、SQL の文を中に持つ。
// 理由に入れる字(コマンドの行、エラーの文、出力の行)は SQL に渡さず、SQL が返す前と後の文の間に JavaScript が入れる(NUL と片方だけのサロゲートが別の字にならないようにするため)。
const SQL = {
  引用符: `SELECT 'コマンドの二重引用符が閉じていない: ' AS 前 WHERE ? = 1`,
  語の数: `SELECT 'コマンドがない: ' AS 前 WHERE ? = 0`,
  // 欄がないか、値が null、false、0、空の字なら外れ
  撮る欄: `WITH 材料(j) AS (VALUES (?)) SELECT 'cwd か photos がない' AS 文 FROM 材料
    WHERE coalesce(j -> '$.cwd', 'null') IN ('null', 'false', '0', '""') OR coalesce(j -> '$.photos', 'null') IN ('null', 'false', '0', '""')`,
  撮るコマンドを読めない: `SELECT '赤い枠を撮るテストのコマンドを読めない(' AS 前, ')。' AS 後, 'ユーザーが次にすること: 一時フォルダの db-run.json が消されていないかを確かめてから、もう一度実行する。' AS 次, 2 AS 終了`,
  撮った結果: `SELECT '赤い枠を撮るテストが失敗した(' AS 前, ')。' AS 後, 'ユーザーが次にすること: 失敗が「頭が WC の行が」のときは、テスト用の DB に残った、頭が \`WC\` の行を消し、「入れる前とあとで件数が違う」のときは、テスト用の DB に、頭が \`WC\` の行が残っていないかを確かめて消し、ほかの失敗のときは、テスト用の DB が動いているかを確かめてから、もう一度実行する。ブラウザの起動か、準備の一式の設定による \`secrets/\` の \`.env\` のファイルの読み込みが止められたときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する。' AS 次 WHERE ? = 1 OR ? IS NOT 0`,
  // 引数は JSON の字にしたコマンドの名前
  読むコマンド: `SELECT 'db-run.json の normalRow が npm のコマンドでない' AS 文 WHERE ? IS NOT '"npm"'`,
  読むコマンドを読めない: `SELECT 'ふだんの 1 行を読むテストのコマンドを読めない(' AS 前, ')' AS 後, 'ユーザーが次にすること: 理由の行が挙げたことを確かめてから、もう一度実行する' AS 次, 2 AS 終了`,
  読んだ結果: `SELECT 1 AS 外れ WHERE ? IS NOT 0`,
  // 引数は順に、出力の行の配列、調べて合わせるに回す語の配列。語を持つ最初の行の番号を返す
  回す行: `SELECT l.key AS 番号, '回す: 調べて合わせる' || char(10) || '理由: ' AS 前 FROM json_each(?) l
    WHERE EXISTS (SELECT 1 FROM json_each(?) w WHERE instr(l.value, w.value) > 0) ORDER BY l.key LIMIT 1`,
  読むテストの失敗: `SELECT 'ふだんの 1 行を読むテストが失敗した(' AS 前, ')' AS 後, 'ユーザーが次にすること: 理由の行が挙げた事実を、準備の一式の準備情報(info/準備情報.json。前の形のときは、リファレンス references/調べて合わせる.md の「古い方法」の章の表のパス)と、テスト用の DB の表の定義と初めのデータで確かめてから、もう一度実行する。ブラウザの起動か、準備の一式の設定による secrets/ の .env のファイルの読み込みが止められたときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する' AS 次`,
};

let db;
// SQL の 1 文を動かし、最初の 1 行を返す。当たる行がなければ undefined。
function judge(name, ...args) {
  if (!db) {
    const emit = process.emitWarning;
    // SQLite の ExperimentalWarning だけを出さない
    process.emitWarning = (w, ...rest) => { if (/SQLite is an experimental feature/.test(String(w?.message ?? w))) return; emit.call(process, w, ...rest); };
    try { db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:'); }
    finally { process.emitWarning = emit; }
  }
  return db.prepare(SQL[name]).get(...args);
}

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
  const open = judge('引用符', Number(quoted));
  if (open) throw new Error(open.前 + line);
  if (cur !== null) out.push(cur);
  return out;
}

// 先頭の「名前=値」の語を環境変数に分け、残りをコマンドと引数にする。
function parseCommand(line) {
  const words = tokenize(line);
  const env = {};
  // コマンドの前に書かれた環境変数を、引数と分けて渡すため。
  while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) { const w = words.shift(); const i = w.indexOf('='); env[w.slice(0, i)] = w.slice(i + 1); }
  const none = judge('語の数', words.length);
  if (none) throw new Error(none.前 + line);
  return { env, cmd: words[0], args: words.slice(1) };
}

// テストの失敗の 1 行目を、標準エラーか標準出力の、失敗を言う最初の行から取る。
function firstFailure(stdout, stderr) {
  const lines = (stderr + '\n' + stdout).split('\n').map(l => l.trim()).filter(Boolean);
  return lines.find(l => /Error|失敗|頭が WC|件数が違う|✘|failed/i.test(l)) || lines[0] || '出力なし';
}

// テストの出力から、失敗の 1 行目を取る。Error の行がないときは、最後の空でない行にする。
function normalRowFailure(text) {
  const lines = String(text).split('\n').map(l => l.trim()).filter(Boolean);
  return lines.find(l => /Error:|失敗|止まる/.test(l)) || lines[lines.length - 1] || '出力なし';
}

// Windows の npm は npm.cmd でシェルを通さずに起動できないので、node の場所の npm-cli.js を node で実行する。見つからないときは npm の名前で実行する。
// unixToo は、Windows でないときも node の場所の npm-cli.js を探す(normal-row の起動の仕方)。
function resolveCommand(cmd, args, { unixToo = false } = {}) {
  if (cmd === 'npm' && (unixToo || process.platform === 'win32')) {
    const dir = path.dirname(process.execPath);
    const places = [path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...(unixToo ? [path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')] : [])];
    const cli = places.find(p => fs.existsSync(p));
    if (cli) return [process.execPath, [cli, ...args]];
  }
  return [cmd, args];
}

// 分けたコマンドを cwd のフォルダで実行する。photos、normal-row、measure-screen.js の測るテストと調べるテストが、同じ呼び方をする。
function runCommand(command, cwd, opts) {
  const [cmd, args] = resolveCommand(command.cmd, command.args, opts);
  return spawnSync(cmd, args, { cwd, env: Object.assign({}, process.env, command.env), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const stop = (reason, next, code = 2) => { process.stderr.write('理由: ' + reason + '\n' + next + '\n'); return code; };

function photos(tmp) {
  let run, command;
  try {
    run = JSON.parse(fs.readFileSync(path.join(tmp, 'db-run.json'), 'utf8'));
    // 中身が入れ子の値は空の物に、数の無限大は 1 にして渡す(SQLite の入れ子の上限と、JSON にできない数を避ける。どちらも欄がある値のまま)。
    const lack = judge('撮る欄', JSON.stringify({ cwd: run.cwd, photos: run.photos }, (k, v) => (k && v && typeof v === 'object' ? {} : v === Infinity || v === -Infinity ? 1 : v)));
    if (lack) throw new Error(lack.文);
    command = parseCommand(run.photos);
  } catch (e) {
    const t = judge('撮るコマンドを読めない');
    return stop(t.前 + String(e.message).split('\n')[0] + t.後, t.次, t.終了);
  }
  const r = runCommand(command, run.cwd);
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  // 写真を切り出すブラウザがないときは、テストの失敗でなく、パッケージがないとして、聞く step へ回す。
  const lack = r.status === 0 ? null : /パッケージがない: .*/.exec((r.stdout || '') + '\n' + (r.stderr || ''));
  if (lack) return stop(lack[0], 'ユーザーが次にすること: step 1-2 へ進む(前提ツールを入れてよいかを 1 回だけ聞き、入れてから、この step を続ける)。', 127);
  const failed = judge('撮った結果', Number(Boolean(r.error)), r.status);
  if (failed) {
    const line = r.error ? String(r.error.message).split('\n')[0] : firstFailure(r.stdout || '', r.stderr || '');
    return stop(failed.前 + line + failed.後, failed.次);
  }
  return 0;
}

function normalRow(tmp) {
  const bad = reason => stop(reason, 'ユーザーが次にすること: 理由の行が挙げたことを確かめてから、もう一度実行する');
  const c = spawnSync(process.execPath, [path.join(__dirname, 'measure-breaks.js'), '--config-from', path.join(tmp, 'target.json')], { encoding: 'utf8' });
  if (c.status !== 0) return bad('測る設定を書けない(' + (c.stderr.split('\n')[0] || '終了コード ' + c.status) + ')');
  let run, command;
  try {
    run = JSON.parse(fs.readFileSync(path.join(tmp, 'db-run.json'), 'utf8'));
    command = parseCommand(run.normalRow);
    const other = judge('読むコマンド', JSON.stringify(command.cmd));
    if (other) throw new Error(other.文);
  } catch (e) { const t = judge('読むコマンドを読めない'); return stop(t.前 + e.message + t.後, t.次, t.終了); }
  const r = runCommand(command, run.cwd, { unixToo: true });
  if (!judge('読んだ結果', r.status)) return 0;
  const out = (r.stdout || '') + '\n' + (r.stderr || '') + (r.error ? '\n' + r.error.message : '');
  // 調べて合わせるサブエージェントが原因を読めるよう、テストの出力の終わりを標準エラーに残す。
  process.stderr.write(out.split('\n').filter(Boolean).slice(-20).map(l => '| ' + l).join('\n') + '\n');
  const lines = out.split('\n').map(l => l.trim());
  // 回す語は NUL も U+0001 も持たないので、NUL を U+0001 に替えても当たる行は変わらない(NUL の後ろが切れないようにする)。
  const routed = judge('回す行', JSON.stringify(lines.map(l => l.replaceAll('\0', '\u0001'))), JSON.stringify(ROUTE_WORDS));
  if (routed) { process.stdout.write(routed.前 + lines[routed.番号] + '\n'); return 7; }
  const t = judge('読むテストの失敗');
  return stop(t.前 + normalRowFailure(out) + t.後, t.次);
}

const STEPS = { photos, 'normal-row': normalRow };
function main(argv) {
  if (argv.length !== 4 || argv[0] !== '--step' || !Object.hasOwn(STEPS, argv[1]) || argv[2] !== '--tmp' || !argv[3]) { process.stderr.write(USAGE); return 2; }
  return STEPS[argv[1]](argv[1] === 'normal-row' ? path.resolve(argv[3]) : argv[3]);
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { tokenize, parseCommand, resolveCommand, runCommand, firstFailure, normalRowFailure, ROUTE_WORDS };
