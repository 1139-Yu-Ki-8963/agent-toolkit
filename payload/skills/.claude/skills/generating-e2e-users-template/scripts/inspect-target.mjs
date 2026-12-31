#!/usr/bin/env node
// 目的: 利用者のファイルの書く先(<アプリのリポジトリのパス>/e2e/secrets/users.env)を、secrets/ の中を開かずに調べる。e2e のフォルダと users.env があるか、アプリのリポジトリが git のリポジトリの中か、git の除外に e2e/secrets/ があるかを決める。
// 引数: "<アプリのリポジトリのパス>" "<一時フォルダのパス>"
// 読むもの: 決まり scripts/決まり/まとめ.sql/書く先を調べる前.sql(呼び出しの誤りで止まるか)、<アプリのリポジトリのパス> の下のフォルダとファイルがあるか(中身は開かない)、git の設定(git rev-parse と git check-ignore の結果だけ)。形のファイル references/書く先.schema.json
// 書くもの: <一時フォルダのパス>/書く先.json(標準出力にも同じ JSON を出す)
// 終了コード: 0 は調べた。2 は node:sqlite がない版の node(理由は共通の 確かめる.mjs が出す)か、呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない。一時フォルダに JSON を書けないか、書いた JSON が形に合わないか、形を確かめられないときも 2
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handOver } from './list-account-files.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { gitLinePrefix } from '../../共通/scripts/git-line-prefix.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// 利用者のファイルの、アプリのリポジトリからの相対パス。次のスキル setting-up-e2e-test-harness が読むパスと同じ字にする
export const USERS_ENV = 'e2e/secrets/users.env';
// git の除外に追加する行の、アプリのリポジトリからの相対パス。アプリのリポジトリが git のルートのときは、次のスキルが追加する行と同じ字になる
export const EXCLUDE_LINE = 'e2e/secrets/';
export const TARGET_FILE = '書く先.json';

const git = (repo, args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });

// git の除外のファイルの行は、git のルートからのパスとして読まれるので、アプリのリポジトリが git のルートの下のフォルダのときは、ルートからのパスを前に付ける
// (記号を字のまま読ませる直しは、gitLinePrefix が持つ)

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
    if (prefix.status === 0) excludeLine = `${gitLinePrefix(prefix.stdout)}${EXCLUDE_LINE}`;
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
if (直接か(import.meta.url)) {
  const [repo, tmp, ...extra] = process.argv.slice(2);
  // 呼び出しの誤り(引数、一時フォルダ、アプリのリポジトリのフォルダ)で止まるかは、決まり 決まり/まとめ.sql/書く先を調べる前.sql が決める
  const [stop] = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/書く先を調べる前.sql', import.meta.url)), inputs: { repo: { 値: repo ?? '' }, tmp: { 値: tmp ?? '' }, 余り: { 値: String(extra.length) } } }).問題;
  if (stop) {
    console.error(止まる文(stop.理由, stop.直し方));
    process.exit(stop.終了);
  }
  const target = inspectTarget(repo);
  handOver([path.join(tmp, TARGET_FILE)], target);
  console.log(JSON.stringify(target, null, 2));
}

// 決まりの .sql(書き出す.mjs の --事実)に渡す事実。書く先の調べに、OS の名前と users.env の権限(読む、書く、実行するの 9 ビット。中身は開かない)を足す
export default function facts(values) {
  const target = inspectTarget(values.repo);
  return { 対象: { ...target, platform: process.platform, mode: target.usersEnvExists ? (fs.statSync(target.usersEnv).mode & 0o777).toString(8) : null } };
}
