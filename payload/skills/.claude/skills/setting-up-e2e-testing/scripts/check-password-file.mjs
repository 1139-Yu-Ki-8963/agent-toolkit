#!/usr/bin/env node
// パスワードのファイルが、変数の名前をそろえて持ち、値が空でないかを確かめ、結果を JSON 1 つで出す(step 5-1)。
// 使い方: node check-password-file.mjs <アプリのリポジトリのパス> <パスワードのファイルのパス か ない> [<変数の名前>...]
// 出力: { "file": "渡されていない"|"ない"|"ある"|"読めない", "place": "リポジトリの外"|"git の除外にある"|"git の除外にない"|null, "path": <絶対のパス>|null, "ready": [...], "missing": [...] }
// path は、渡したパスを絶対のパスにした字で、準備情報の アカウント.passwordFile の value にそのまま書く(e2e.config.ts と準備の検査は、この絶対のパスで開く)。
// ファイルの値は、変数の名前と空かどうかを見るためだけに読み、出力にも、誤りの文にも出さない。
// 2 つ目の引数が「ない」のときは「渡されていない」、存在しないパスは「ない」とする。place が「git の除外にない」ときは、値を読まない。
// パスの頭の ~/ はホームのフォルダに展開し、相対のパスはアプリのリポジトリのパスから解く。
// 変数の名前が 0 個のときは、file と place と path だけを決め、ready と missing を空にする。
// 呼び出しの誤りの文は、引数の字を出さず、引数の番号だけを出す。
// スクリプトは、ファイルを動かさず、git の除外を書き換えない。
// 終了コード: 0 はどの状態でも(止めない)、2 は呼び出しの誤りだけ。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';

const [repo, given, ...args] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!repo || !given) stop('check-password-file.mjs <アプリのリポジトリのパス> <パスワードのファイルのパス か ない> [<変数の名前>...]');
args.forEach((n, i) => { if (!/^[A-Z][A-Z0-9_]*$/.test(n)) stop(`${i + 3} 番目の引数: 変数の名前は英大文字と数字と _ だけ`); });
const names = [...new Set(args)];
let repoReal;
try {
  repoReal = fs.realpathSync(repo);
} catch {
  stop(`アプリのリポジトリのパスがない: ${repo}`);
}
const out = (file, place, where, ready) => {
  console.log(JSON.stringify({ file, place, path: where, ready, missing: names.filter((n) => !ready.includes(n)) }));
  process.exit(0);
};
if (given === 'ない') out('渡されていない', null, null, []);
const expanded = given === '~' || given.startsWith('~/') ? path.join(os.homedir(), given.slice(1)) : given;
const abs = path.resolve(repoReal, expanded);
let fileReal;
try {
  fileReal = fs.realpathSync(abs);
} catch {
  out('ない', null, abs, []);
}
const rel = path.relative(repoReal, fileReal);
const inside = rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
let place = 'リポジトリの外';
if (inside) {
  const git = spawnSync('git', ['-C', repoReal, 'check-ignore', '-q', fileReal], { encoding: 'utf8' });
  if (git.status !== 0 && git.status !== 1) stop(`git の除外を調べられない: ${repo}`);
  place = git.status === 0 ? 'git の除外にある' : 'git の除外にない';
}
if (place === 'git の除外にない') out('ある', place, abs, []);
let values;
try {
  values = parseEnv(fs.readFileSync(fileReal, 'utf8'));
} catch {
  out('読めない', place, abs, []);
}
out('ある', place, abs, names.filter((n) => typeof values[n] === 'string' && values[n] !== ''));
