#!/usr/bin/env node
// 目的: 利用者のファイルの書く先(<アプリのリポジトリのパス>/e2e/secrets/users.env)を、secrets/ の中を開かずに調べる。e2e のフォルダと users.env があるか、アプリのリポジトリが git のリポジトリの中か、git の除外に e2e/secrets/ があるかを決める。
// 引数: "<アプリのリポジトリのパス>" "<一時フォルダのパス>"
// 読むもの: <アプリのリポジトリのパス> の下のフォルダとファイルがあるか(中身は開かない)、git の設定(git rev-parse と git check-ignore の結果だけ)
// 書くもの: <一時フォルダのパス>/書く先.json(標準出力にも同じ JSON を出す)
// 終了コード: 0 は調べた。2 は呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// 利用者のファイルの、アプリのリポジトリからの相対パス。次のスキル setting-up-e2e-test-harness が読むパスと同じ字にする
export const USERS_ENV = 'e2e/secrets/users.env';
// git の除外に追加する行。次のスキルが追加する行と同じ字にする
export const EXCLUDE_LINE = 'e2e/secrets/';
export const TARGET_FILE = '書く先.json';

const git = (repo, args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });

export function inspectTarget(repo) {
  const full = path.resolve(repo);
  const usersEnv = path.join(full, USERS_ENV);
  const inside = git(full, ['rev-parse', '--is-inside-work-tree']);
  const inGit = inside.status === 0 && inside.stdout.trim() === 'true';
  let excludeFile = null;
  let ignored = false;
  if (inGit) {
    const p = git(full, ['rev-parse', '--git-path', 'info/exclude']);
    if (p.status === 0) excludeFile = path.resolve(full, p.stdout.trim());
    // e2e/secrets/ のフォルダが git の除外か .gitignore に当たるかを、ファイルを開かずに git に聞く
    // (users.env のファイルで聞くと、*.env のような規則にも当たり、secrets/ のほかのファイルが除外されないまま残るため)
    ignored = git(full, ['check-ignore', '-q', '--no-index', EXCLUDE_LINE]).status === 0;
  }
  return {
    repo: full.split(path.sep).join('/'),
    usersEnv: usersEnv.split(path.sep).join('/'),
    e2eExists: fs.existsSync(path.join(full, 'e2e')),
    usersEnvExists: fs.existsSync(usersEnv),
    inGit,
    excludeFile: excludeFile ? excludeFile.split(path.sep).join('/') : null,
    ignored,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [repo, tmp, ...extra] = process.argv.slice(2);
  if (!repo || !tmp || extra.length > 0 || !fs.existsSync(tmp)) {
    console.error('理由: 引数が、node scripts/inspect-target.mjs "<アプリのリポジトリのパス>" "<一時フォルダのパス>" の形でないか、一時フォルダがない。');
    console.error('ユーザーが次にすること: 2 つのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    console.error(`理由: ${repo} はフォルダでない。`);
    console.error('ユーザーが次にすること: アプリのリポジトリのフォルダのパスを渡して、もう一度依頼する。');
    process.exit(2);
  }
  const target = inspectTarget(repo);
  fs.writeFileSync(path.join(tmp, TARGET_FILE), JSON.stringify(target, null, 2) + '\n');
  console.log(JSON.stringify(target, null, 2));
}
