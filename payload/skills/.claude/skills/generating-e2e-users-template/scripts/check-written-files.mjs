#!/usr/bin/env node
// 目的: step 5-1 で write-users-env.mjs が直接書いたファイルを、users.env を開かずに確かめる。<アプリのリポジトリのパス>/e2e/secrets/users.env があるか、write-users-env.mjs が書いたときの users.env の権限が 600 か(Windows では見ない)、行を追加した git の除外のファイルがあるか、git のリポジトリの中のときに e2e/secrets/ が git の除外に当たるかを見る。
// 引数: "<一時フォルダのパス>" "<アプリのリポジトリのパス>"
// 読むもの: <一時フォルダのパス>/書いた結果.json、users.env の有無と権限(中身は開かない)、git の設定(git rev-parse と git check-ignore の結果だけ)。形のファイル references/書いた結果.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(標準出力に 1 行。合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は確かめに合う。1 は合わない。2 は呼び出しの誤りか、書いた結果.json を読めない。一時フォルダの JSON が形に合わないか、形を確かめられないときも 2
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readShaped, stopOnShapeError } from './shape-guard.mjs';
import { inspectTarget, EXCLUDE_LINE } from './inspect-target.mjs';
import { WRITTEN_FILE } from './write-users-env.mjs';

// 合わない点の文の一覧を返す。合うときは空
export function checkWritten(written, repo, platform = process.platform) {
  const target = inspectTarget(repo);
  const errors = [];
  if (!target.usersEnvExists) errors.push(`${target.usersEnv} がない`);
  else if (written.written && platform !== 'win32') {
    // 権限の数のうち、読む、書く、実行するの 9 ビットだけを比べる(ファイルの種類のビットを除くため)
    const mode = fs.statSync(target.usersEnv).mode & 0o777;
    if (mode !== 0o600) errors.push(`${target.usersEnv} の権限が 600 でなく ${mode.toString(8)}`);
  }
  if (written.excludeAdded && !fs.existsSync(written.excludeFile)) errors.push(`${written.excludeFile} がない`);
  if (target.inGit && !target.ignored) errors.push(`${EXCLUDE_LINE} が git の除外に当たらない`);
  return errors;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tmp, repo, ...extra] = process.argv.slice(2);
  if (!tmp || !repo || extra.length > 0) {
    console.error('理由: 引数が、node scripts/check-written-files.mjs "<一時フォルダのパス>" "<アプリのリポジトリのパス>" の形でない。');
    console.error('ユーザーが次にすること: 2 つのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  const written = stopOnShapeError(() => readShaped(path.join(tmp, WRITTEN_FILE)));
  const errors = checkWritten(written, repo);
  if (errors.length > 0) {
    console.error(`理由: 書いたファイルが確かめに合わない(${errors.join('、')})。`);
    console.error('ユーザーが次にすること: 理由が指すファイルと git の設定(.gitignore の否定の行など)を確かめてから、もう一度依頼する。');
    process.exit(1);
  }
  console.log('書いたファイル: 確かめに合う');
}
