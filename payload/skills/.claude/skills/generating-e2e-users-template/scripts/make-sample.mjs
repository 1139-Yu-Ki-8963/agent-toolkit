#!/usr/bin/env node
// 目的: 架空のアプリ「図書館の予約」のリポジトリ(利用者の表を持つ docs/test-users.md)で、inspect-target.mjs、list-account-files.mjs、read-masked.mjs、check-users.mjs、write-users-env.mjs、show-password-places.mjs を順に流し、最終出力の見本(e2e/secrets/users.env)と、使う人がすることの枠(使う人がすること.txt)を書く。日時と乱数を持たないので、流すたびに同じ中身になる
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダのスクリプト
// 書くもの: <見本のフォルダ>/library-app/docs/test-users.md、<見本のフォルダ>/library-app/e2e/secrets/users.env、<見本のフォルダ>/使う人がすること.txt。作業用に環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書いた。2 は引数の誤りか、同じフォルダのスクリプトが 0 で終わらなかった
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const repo = path.resolve(out, 'library-app');
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'users-sample-'));
// 同じフォルダのスクリプトを流し、0 で終わらなかったときは、その標準エラーの 1 行目を添えて止まる
const run = (name, args) => {
  const r = spawnSync(process.execPath, [path.join(here, name), ...args], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`${name} が終了コード ${r.status} で終わった(${(r.stderr || r.stdout).split('\n')[0]})。スクリプトを単独で流して直してください。`);
    process.exit(2);
  }
  return r.stdout;
};
try {
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', 'test-users.md'), [
    '# テスト用の利用者',
    'ログインに使う利用者は、この表に載っているものだけです。',
    '| ログイン名 | 呼び名 | 権限 | パスワード |',
    '|---|---|---|---|',
    '| admin | 管理者 | admin | sample-password-1 |',
    '| staff | 職員 | staff | sample-password-2 |',
    '',
  ].join('\n'));
  run('inspect-target.mjs', [repo, work]);
  const files = JSON.parse(run('list-account-files.mjs', [repo, path.join(repo, 'e2e'), 'なし', '--out', work])).files;
  run('read-masked.mjs', ['--out', work, ...files.map((f) => path.join(repo, f))]);
  const ev = (line, quote) => ({ path: 'docs/test-users.md', line, quote });
  const user = (id, role, line) => ({ id, role, evidence: ev(line, `| ${id} | ${role} |`), roleColumn: { line: 3, name: '呼び名' }, password: { path: 'docs/test-users.md', line } });
  const result = {
    declared: ev(2, 'ログインに使う利用者は、この表に載っているものだけです。'),
    users: [user('admin', '管理者', 5), user('staff', '職員', 6)],
    outside: [],
    undecided: [],
  };
  const resultFile = path.join(work, '利用者の結果.json');
  fs.writeFileSync(resultFile, JSON.stringify(result));
  run('check-users.mjs', [resultFile, repo, work]);
  run('write-users-env.mjs', [work, repo]);
  fs.writeFileSync(path.join(out, '使う人がすること.txt'), run('show-password-places.mjs', [work, repo, '--platform', 'mac']));
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
