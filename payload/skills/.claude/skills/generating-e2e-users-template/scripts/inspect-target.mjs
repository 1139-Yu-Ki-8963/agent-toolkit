#!/usr/bin/env node
// 目的: node の版がこのスキルに足りるかを確かめ、利用者のファイルの書く先(<アプリのリポジトリのパス>/e2e/secrets/users.env)を、secrets/ の中を開かずに調べる。e2e のフォルダと users.env があるか、アプリのリポジトリが git のリポジトリの中か、git の除外に e2e/secrets/ があるかを決める。
// 引数: "<アプリのリポジトリのパス>" "<一時フォルダのパス>"
// 読むもの: <アプリのリポジトリのパス> の下のフォルダとファイルがあるか(中身は開かない)、git の設定(git rev-parse と git check-ignore の結果だけ)。形のファイル references/書く先.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: <一時フォルダのパス>/書く先.json(標準出力にも同じ JSON を出す)
// 終了コード: 0 は調べた。5 は node の版が足りない。2 は呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない。一時フォルダに JSON を書けないか、書いた JSON が形に合わないか、形を確かめられないときも 2
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeShaped, stopOnShapeError } from './shape-guard.mjs';

// 利用者のファイルの、アプリのリポジトリからの相対パス。次のスキル setting-up-e2e-test-harness が読むパスと同じ字にする
export const USERS_ENV = 'e2e/secrets/users.env';
// git の除外に追加する行の、アプリのリポジトリからの相対パス。アプリのリポジトリが git のルートのときは、次のスキルが追加する行と同じ字になる
export const EXCLUDE_LINE = 'e2e/secrets/';
export const TARGET_FILE = '書く先.json';

// このスキルが動く node の版(20.12.0 以上。21 系は 21.7.0 以上)か。read-masked.mjs が使う node:util の parseEnv が、この版から入ったため
export function isNodeEnough(version) {
  const [major, minor] = version.split('.').map(Number);
  if (major === 20) return minor >= 12;
  if (major === 21) return minor >= 7;
  return major > 21;
}

const git = (repo, args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });

// git の除外のファイルの行は、git のルートからのパスとして読まれるので、アプリのリポジトリが git のルートの下のフォルダのときは、ルートからのパスを前に付ける
// (フォルダの名前の *、?、[、\ と、先頭の # と ! は、git が記号として読むので、\ を付けて字のまま読ませる)
const excludeLineOf = (prefix) => `${prefix.replace(/[\\*?[]/g, '\\$&').replace(/^[#!]/, '\\$&')}${EXCLUDE_LINE}`;

export function inspectTarget(repo) {
  const full = path.resolve(repo);
  const usersEnv = path.join(full, USERS_ENV);
  const inside = git(full, ['rev-parse', '--is-inside-work-tree']);
  const inGit = inside.status === 0 && inside.stdout.trim() === 'true';
  let excludeFile = null;
  let excludeLine = EXCLUDE_LINE;
  let ignored = false;
  if (inGit) {
    const p = git(full, ['rev-parse', '--git-path', 'info/exclude']);
    if (p.status === 0) excludeFile = path.resolve(full, p.stdout.trim());
    const prefix = git(full, ['rev-parse', '--show-prefix']);
    // git の出力の末尾の改行だけを外し、フォルダの名前の末尾の空白は残す
    if (prefix.status === 0) excludeLine = excludeLineOf(prefix.stdout.replace(/\r?\n$/, ''));
    // e2e/secrets/ のフォルダが git の除外か .gitignore に当たるかを、ファイルを開かずに git に聞く
    // (users.env のファイルで聞くと、*.env のような規則にも当たり、secrets/ のほかのファイルが除外されないまま残るため)
    ignored = git(full, ['check-ignore', '-q', '--no-index', EXCLUDE_LINE]).status === 0;
  }
  return {
    // OS が違っても同じ形のパスを出すため、Windows の \ の区切りを / にそろえる(usersEnv と excludeFile も同じ)
    repo: full.split(path.sep).join('/'),
    usersEnv: usersEnv.split(path.sep).join('/'),
    e2eExists: fs.existsSync(path.join(full, 'e2e')),
    usersEnvExists: fs.existsSync(usersEnv),
    inGit,
    excludeFile: excludeFile ? excludeFile.split(path.sep).join('/') : null,
    excludeLine,
    ignored,
  };
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!isNodeEnough(process.versions.node)) {
    console.error(`理由: node の版 ${process.versions.node} が足りない(20.12.0 以上が要る。21 系は 21.7.0 以上)。`);
    console.error('ユーザーが次にすること: node を新しい版に入れ替えてから、もう一度依頼する。');
    process.exit(5);
  }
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
  stopOnShapeError(() => writeShaped(path.join(tmp, TARGET_FILE), target));
  console.log(JSON.stringify(target, null, 2));
}
