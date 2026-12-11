#!/usr/bin/env node
// 目的: 鍵や接続の URL を出す CLI のコマンドを実行し、標準出力と標準エラーを read-masked.mjs --stdin --secrets に渡して、伏せた出力だけを出す。
// 引数: "<e2e のフォルダ>" <コマンド> [<コマンドの引数>...]
// 読むもの: <e2e のフォルダ>/secrets/users.env と secrets/generated.env(read-masked.mjs が、値を出さずに伏せるために読む)
// 書くもの: なし(伏せた出力を標準出力に出す)
// 終了コード: コマンドの終了コードが 0 でないときは、その終了コード。コマンドが 0 で、伏せる処理が 0 でないときは、伏せる処理の終了コード。2 は呼び出しの誤りか、コマンドを起動できない
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [e2e, command, ...args] = process.argv.slice(2);
if (!e2e || !command) {
  console.error('理由: 引数が足りない。');
  console.error('ユーザーが次にすること: node scripts/run-masked.mjs "<e2e のフォルダ>" <コマンド> [<コマンドの引数>...] の形で実行する。');
  process.exit(2);
}
// シェルを通さずに起動し、組み立てた文字列をシェルに渡さないため、コマンドの名前と引数の配列を渡す。
// maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const ran = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (ran.error) {
  console.error(`理由: コマンド ${command} を起動できない(${ran.error.code || ran.error.message})。`);
  console.error(`ユーザーが次にすること: ${command} がこのマシンにあり、PATH から実行できるかを確かめてから、もう一度実行する。`);
  process.exit(2);
}
const masker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'read-masked.mjs');
// コマンドの標準出力と標準エラーを 1 つの入力にして、伏せる処理に渡す(パスワードの字を画面に出さないため)。
const masked = spawnSync(process.execPath, [masker, '--stdin', '--secrets', e2e], {
  input: (ran.stdout || '') + (ran.stderr || ''), stdio: ['pipe', 'inherit', 'inherit'],
});
process.exit(ran.status || masked.status || 0);
