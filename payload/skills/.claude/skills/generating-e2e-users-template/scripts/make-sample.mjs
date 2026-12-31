#!/usr/bin/env node
// 目的: 架空のアプリ「図書館の予約」のリポジトリ(利用者の表を持つ docs/test-users.md)で、inspect-target.mjs、list-account-files.mjs、read-masked.mjs、確かめる.mjs の形、確かめる.mjs のつながり、決まり/まとめ.sql/check-users.sql、write-users-env.mjs、決まり/まとめ.sql/check-written-files.sql、show-password-places.mjs を順に流し、最終出力の見本(e2e/secrets/users.env)と、ユーザーがすることの枠(ユーザーがすること.txt)を書く。日時と乱数を持たないので、同じ見本のフォルダに流すたびに同じ中身になる
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダのスクリプトと、そのスクリプトが読む references/ の形のファイル
// 書くもの: <見本のフォルダ>/library-app/docs/test-users.md、<見本のフォルダ>/library-app/e2e/secrets/users.env(前に流したときのものは、消してから書く)、<見本のフォルダ>/ユーザーがすること.txt。作業用に環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書いた。2 は引数の誤りか、見本のフォルダか一時フォルダに書けないか、同じフォルダのスクリプトが 0 で終わらなかった
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('見本を書けない(見本のフォルダの引数がないか、引数が 2 つ以上ある)。node scripts/make-sample.mjs "<見本のフォルダ>" の形で、見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const repo = path.resolve(out, 'library-app');
let work = null;
class StepError extends Error {}
// 同じフォルダのスクリプトを流し、0 で終わらなかったときは、その標準エラーの全文を添えた誤りを投げる(一時フォルダを消してから止まるため、ここでは終わらない)
const run = (name, args) => {
  const r = spawnSync(process.execPath, [path.join(here, name), ...args], { encoding: 'utf8' });
  if (r.status !== 0) {
    throw new StepError(`${name} が終了コード ${r.status} で終わった(${(r.stderr || r.stdout).trim()})。スクリプトを単独で流して直してください。`);
  }
  return r.stdout;
};
try {
  work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'users-sample-'));
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  // パスワードの欄の値は、read-masked.mjs が伏せる動きを通すため、流すたびに同じ英数字の字を計算して作る(山かっこの値は、伏せる対象にならない)
  const filler = (n) => createHash('sha256').update(`library-app ${n}`).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(repo, 'docs', 'test-users.md'), [
    '# テスト用の利用者',
    'ログインに使う利用者は、この表に載っているものだけです。',
    '| ログイン名 | 呼び名 | 権限 | パスワード |',
    '|---|---|---|---|',
    `| admin | 管理者 | admin | ${filler(1)} |`,
    `| staff | 職員 | staff | ${filler(2)} |`,
    '| member | 会員 | member | |',
    '',
  ].join('\n'));
  // 前に流したときの users.env があると、「既にある」の表示の見本になるので、見本のフォルダの users.env だけを先に消す
  const oldEnv = path.join(repo, 'e2e', 'secrets', 'users.env');
  if (fs.existsSync(oldEnv)) fs.rmSync(oldEnv);
  run('inspect-target.mjs', [repo, work]);
  const files = JSON.parse(run('list-account-files.mjs', [repo, path.join(repo, 'e2e'), '--out', work])).files;
  run('../../共通/scripts/read-masked.mjs', ['--out', work, ...files.map((f) => path.join(repo, f))]);
  const ev = (line, quote) => ({ path: 'docs/test-users.md', line, quote });
  const people = [['admin', '管理者', 5], ['staff', '職員', 6], ['member', '会員', 7]];
  const result = {
    declared: [ev(2, 'ログインに使う利用者は、この表に載っているものだけです。')],
    users: people.map(([id, role, line]) => ({ path: 'docs/test-users.md', line, idQuote: id, roleQuote: role })),
    roleColumns: [ev(3, '呼び名')],
    passwords: people.slice(0, 2).map(([id, role, line]) => ({ userPath: 'docs/test-users.md', userLine: line, userIdQuote: id, ...ev(line, `| ${id} | ${role} |`) })),
    outside: [],
    undecided: [],
  };
  const resultFile = path.join(work, '利用者の結果.json');
  fs.writeFileSync(resultFile, JSON.stringify(result));
  const shapes = path.join(here, '..', 'references');
  run('../../共通/scripts/shared/確かめる.mjs', ['形', path.join(shapes, '利用者の結果.schema.json'), resultFile]);
  run('../../共通/scripts/shared/確かめる.mjs', ['つながり', path.join(shapes, '利用者の結果.つながり.json'), resultFile, repo]);
  run('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/check-users.sql', '--形', '一覧=../references/読むファイルの一覧.schema.json:2', '--事実', 'list-account-files.mjs', `結果=${resultFile}`, `repo:=${repo}`, `一覧=${path.join(work, '読むファイルの一覧.json')}`, `先:=${path.join(work, '利用者の一覧.json')}`]);
  run('write-users-env.mjs', [work, repo]);
  run('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/check-written-files.sql', '--形', '書いた=../references/書いた結果.schema.json:2', '--事実', 'inspect-target.mjs', `repo:=${repo}`, `書いた=${path.join(work, '書いた結果.json')}`]);
  fs.writeFileSync(path.join(out, 'ユーザーがすること.txt'), run('show-password-places.mjs', [work, repo, '--platform', 'mac']));
} catch (e) {
  // ファイルを読み書きするときの誤りは code を持つ。code を持たない誤りは、このスクリプトの不具合なので、隠さずにそのまま投げる
  if (!(e instanceof StepError) && !e.code) throw e;
  console.error(e instanceof StepError ? e.message : `見本を書けない(${e.code}${e.path ? `: ${e.path}` : ''})。見本のフォルダと、環境変数 TMPDIR のフォルダに書けるかを確かめてから、もう一度流してください。`);
  process.exitCode = 2;
} finally {
  if (work) fs.rmSync(work, { recursive: true, force: true });
}
