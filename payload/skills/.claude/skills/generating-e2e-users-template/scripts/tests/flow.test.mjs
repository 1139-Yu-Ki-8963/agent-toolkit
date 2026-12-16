#!/usr/bin/env node
// 目的: 架空のアプリのリポジトリで、step 3-2 から 7-1 のスクリプト(inspect-target.mjs、list-account-files.mjs、read-masked.mjs、check-users.mjs、write-users-env.mjs、check-final-outputs.mjs、show-password-places.mjs)を順に流し、書く先の調べ、利用者の結果の確かめ(呼び名の重なり、宣言したファイルの外の行、「決まらない」)、users.env の書き方(ないときだけ書き、権限 600、PASSWORD は空、既にあるときは書かない)、git の除外の 1 行、使う人がすることの枠(環境ごとの開くコマンドと囲み方、Windows の \\ の区切り、ないファイル、画面のない環境、表、users.env が前からあったときの追加する行)と、*.env の規則だけでは e2e/secrets/ が除外されているとしないことを確かめる。同じ ID で呼び名が違う 2 行が users.env の 2 組になること、Markdown の表で ID がセルの字と完全に同じか・呼び名が呼び名の欄の見出しの位置のセルの字か・根拠のパスが読むファイルの一覧にあるかの確かめ、step 4-1 の 1 人 1 行の表、secrets/ の権限 700、値を ' で囲む注意、wslpath がないときのパスも確かめる。どの出力も、架空のパスワードの字を持たないことも確かめる
// 引数: なし
// 読むもの: 1 つ上の scripts/ のスクリプトと、スキルの SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { namesOf, listOf } from '../check-users.mjs';
import { fillTemplate } from '../write-users-env.mjs';
import { openCommand, placesText } from '../show-password-places.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..');
const skillMd = path.join(here, '..', '..', 'SKILL.md');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'users-flow-test-'));
const run = (name, args) => spawnSync(process.execPath, [path.join(scripts, name), ...args], { encoding: 'utf8' });
// 架空のパスワード。どの出力にも出ないことを確かめる
const PASSWORDS = ['Sentinel-Pw-A1', 'Sentinel-Pw-B2', 'Sentinel-Pw-X3', 'Sentinel-Pw-C3'];
const leaks = (r) => PASSWORDS.some((p) => `${r.stdout}${r.stderr}`.includes(p));

try {
  const repo = path.join(root, 'app');
  const tmp = path.join(root, 'work');
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'db'));
  fs.mkdirSync(tmp);
  spawnSync('git', ['init', '-q', repo]);
  fs.writeFileSync(path.join(repo, 'docs', '利用者.md'), [
    '# 利用者',
    'ログインに使う利用者は、この表に載っているものだけです。',
    '呼び名は、テストケースの「だれ:」で利用者を指す名前です。',
    '| ログイン名 | 呼び名 | 権限 | パスワード |',
    '|---|---|---|---|',
    `| ten-a | 店長A | viewer | ${PASSWORDS[0]} |`,
    `| ten_a | 店長B | viewer | ${PASSWORDS[1]} |`,
    `| ten-a | 南店の店長 | manager | ${PASSWORDS[3]} |`,
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(repo, 'db', 'seed.sql'), `INSERT INTO users (login_id, password) VALUES ('extra-user', '${PASSWORDS[2]}');\n`);

  // step 3-2: 書く先を調べる
  let r = run('inspect-target.mjs', [repo, tmp]);
  assert.equal(r.status, 0, `inspect-target.mjs は 0(${r.stderr})`);
  const target = JSON.parse(r.stdout);
  assert.deepEqual([target.e2eExists, target.usersEnvExists, target.inGit, target.ignored], [false, false, true, false], 'e2e も users.env もなく、git の中で、除外されていない');

  // step 3-3 と 3-4: 読むファイルを選び、伏せて読む
  r = run('list-account-files.mjs', [repo, path.join(repo, 'e2e'), 'なし', '--out', tmp]);
  assert.equal(r.status, 0, `list-account-files.mjs は 0(${r.stderr})`);
  const files = JSON.parse(r.stdout).files;
  assert.ok(files.includes('docs/利用者.md') && files.includes('db/seed.sql'), '利用者の表と seed を読むファイルに選ぶ');
  r = run('read-masked.mjs', ['--out', tmp, ...files.map((f) => path.join(repo, f))]);
  assert.equal(r.status, 0, `read-masked.mjs は 0(${r.stderr})`);
  const masked = r.stdout.trim().split('\n').map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(!PASSWORDS.some((p) => masked.includes(p)) && masked.includes('<パスワードの字>'), '伏せて読んだ中身は、パスワードの字を持たない');
  assert.ok(masked.includes("VALUES ('extra-user', '<パスワードの字>')"), '1 行の INSERT は、パスワードの列と同じ位置の値を伏せ、ID の値は伏せない');

  // step 3-5 と 3-6: 実行者が決めた結果を確かめる
  const ev = (line, quote) => ({ path: 'docs/利用者.md', line, quote });
  const result = {
    declared: ev(2, 'ログインに使う利用者は、この表に載っているものだけです。'),
    users: [
      { id: 'ten-a', role: '店長A', evidence: ev(6, '| ten-a | 店長A | viewer |'), roleColumn: { line: 4, name: '呼び名' }, password: { path: 'docs/利用者.md', line: 6 } },
      { id: 'ten_a', role: '店長B', evidence: ev(7, '| ten_a | 店長B | viewer |'), roleColumn: { line: 4, name: '呼び名' }, password: { path: 'docs/利用者.md', line: 7 } },
    ],
    outside: [{ id: 'extra-user', evidence: { path: 'db/seed.sql', line: 1, quote: "'extra-user'" } }],
    undecided: [],
  };
  const resultFile = path.join(tmp, '利用者の結果.json');
  const check = (res) => { fs.writeFileSync(resultFile, JSON.stringify(res)); return run('check-users.mjs', [resultFile, repo, tmp]); };
  const last = (res) => res.stderr.trim().split('\n').pop();
  r = check({ ...result, users: [result.users[0], { ...result.users[1], role: '店長A' }] });
  assert.ok(r.status === 1 && r.stderr.includes('呼び名「店長A」を') && last(r) === '流し直し: できる', `呼び名が重なると 1 で、流し直せる(${r.stderr})`);
  r = check({ ...result, users: [result.users[0], { ...result.users[1], role: '店長' }] });
  assert.ok(r.status === 1 && r.stderr.includes('見出し「呼び名」の位置のセルの字「店長B」と同じでない'), `Markdown の表で、呼び名の欄のセルの字と違う呼び名は 1(${r.stderr})`);
  // X: 呼び名がほかの欄(権限の欄)の字と同じでも、呼び名の欄の位置のセルでなければ 1
  r = check({ ...result, users: [result.users[0], { ...result.users[1], role: 'viewer' }] });
  assert.ok(r.status === 1 && r.stderr.includes('見出し「呼び名」の位置のセルの字'), `呼び名の欄でないセルの字を呼び名にすると 1(${r.stderr})`);
  r = check({ ...result, users: [result.users[0], { ...result.users[1], roleColumn: undefined }] });
  assert.ok(r.status === 1 && r.stderr.includes('$.users[1].roleColumn: Markdown の表の行なのに'), `Markdown の表の行で roleColumn がないと 1(${r.stderr})`);
  r = check({ ...result, users: [{ ...result.users[0], id: 'ten' }, result.users[1]] });
  assert.ok(r.status === 1 && r.stderr.includes('セルの字と完全に同じでない'), `ID がセルの字の一部だけのときは 1(${r.stderr})`);
  fs.writeFileSync(path.join(repo, 'docs', '読まない.md'), `| ten-a | 店長A |\n`);
  r = check({ ...result, users: [{ ...result.users[0], evidence: { path: 'docs/読まない.md', line: 1, quote: '| ten-a | 店長A |' }, roleColumn: undefined }, result.users[1]] });
  assert.ok(r.status === 1 && r.stderr.includes('docs/読まない.md は、読むファイルの一覧(step 3-3)にない'), `読むファイルの一覧にないファイルを根拠にすると 1(${r.stderr})`);
  fs.rmSync(path.join(repo, 'docs', '読まない.md'));
  // V: 同じ ID で呼び名が違う 2 行は、2 件として通り、users.env に 2 組(名前の 2 つ目に _2)を書く
  const twoRoles = { ...result, users: [result.users[0], { ...result.users[0], role: '南店の店長', evidence: ev(8, '| ten-a | 南店の店長 | manager |'), password: { path: 'docs/利用者.md', line: 8 } }] };
  r = check(twoRoles);
  assert.equal(r.status, 0, `同じ ID で呼び名が違う 2 行は通る(${r.stderr})`);
  const two = fillTemplate(fs.readFileSync(path.join(scripts, '..', 'assets', 'users.env.template'), 'utf8'), listOf(twoRoles)).text;
  for (const s of ['E2E_USER_TEN_A_ID=ten-a', 'E2E_USER_TEN_A_ROLE=店長A', 'E2E_USER_TEN_A_2_ID=ten-a', 'E2E_USER_TEN_A_2_ROLE=南店の店長']) assert.ok(two.includes(s), `同じ ID で呼び名が違う 2 行は、users.env の 2 組になる(${s})`);
  r = check({ ...result, users: [result.users[0], { ...result.users[1], password: { path: 'docs/利用者.md', line: 4 } }] });
  assert.ok(r.status === 1 && r.stderr.includes('$.users[1].password: docs/利用者.md:4 の伏せたあとの字は <パスワードの字> を持たない'), `パスワードのない行をパスワードを見る行にすると 1(${r.stderr})`);
  r = check({ ...result, users: [...result.users, { id: 'extra-user', role: 'その他', evidence: { path: 'db/seed.sql', line: 1, quote: "'extra-user'" }, password: null }] });
  assert.ok(r.status === 1 && r.stderr.includes('宣言したファイル docs/利用者.md の外の行'), `宣言したファイルの外の行を users に書くと 1(${r.stderr})`);
  r = check({ ...result, undecided: [{ path: 'docs/利用者.md', line: 6, question: '問い 3' }] });
  assert.ok(r.status === 1 && last(r).startsWith('流し直し: できない'), `「決まらない」の行があると、流し直せない(${r.stderr})`);
  r = check(result);
  assert.equal(r.status, 0, `確かめに合う結果は 0(${r.stderr})`);
  assert.deepEqual(namesOf(['ten-a', 'ten_a', 'x']), ['TEN_A', 'TEN_A_2', 'X'], 'users.env の名前は ID から作り、同じ名前の 2 つ目から _2 を加える');

  // step 4-1: 表示
  r = run('check-users.mjs', ['--show', tmp]);
  assert.equal(r.status, 0, '--show は 0');
  for (const s of [`書く先: ${target.usersEnv}`, '- users.env: ない(書く)', '- git の除外の e2e/secrets/: ない(追加する)', '根拠のファイル: docs/利用者.md', 'パスワードのファイル: docs/利用者.md', '| 名前 | ID | 呼び名 | 根拠の行 | パスワードを見る行 |', '| TEN_A_2 | ten_a | 店長B | 7 | 7 |', '- extra-user: db/seed.sql:1']) assert.ok(r.stdout.includes(s), `step 4-1 の表示が「${s}」を持つ`);
  assert.equal(r.stdout.split('docs/利用者.md').length - 1, 3, 'step 4-1 の表示は、根拠とパスワードのファイルのパスを表の上に 1 回ずつ出し、表の行で繰り返さない(宣言したファイルの行を含めて 3 回)');

  // step 5-1: users.env を書き、git の除外の行を追加する
  r = run('write-users-env.mjs', [tmp, repo]);
  assert.equal(r.status, 0, `write-users-env.mjs は 0(${r.stderr})`);
  const envFile = path.join(repo, 'e2e', 'secrets', 'users.env');
  const env = fs.readFileSync(envFile, 'utf8');
  assert.equal(fs.statSync(envFile).mode & 0o777, 0o600, 'users.env の権限は 600');
  assert.equal(fs.statSync(path.dirname(envFile)).mode & 0o777, 0o700, 'secrets/ のフォルダの権限は 700');
  for (const s of ['E2E_USER_TEN_A_ID=ten-a', 'E2E_USER_TEN_A_ROLE=店長A', 'E2E_USER_TEN_A_PASSWORD=\n', 'E2E_USER_TEN_A_2_ID=ten_a', 'E2E_USER_TEN_A_2_ROLE=店長B']) assert.ok(env.includes(s), `users.env が「${s.trim()}」を持つ`);
  assert.ok(!env.includes('extra-user'), '宣言したファイルの外の利用者は書かない');
  const written = JSON.parse(fs.readFileSync(path.join(tmp, '書いた結果.json'), 'utf8'));
  assert.equal(env.split('\n')[written.passwordLines.TEN_A - 1], 'E2E_USER_TEN_A_PASSWORD=', '書いた結果の行の番号が、PASSWORD の行を指す');
  const exclude = fs.readFileSync(path.join(repo, '.git', 'info', 'exclude'), 'utf8');
  assert.ok(exclude.split('\n').includes('e2e/secrets/'), 'git の除外に e2e/secrets/ の 1 行を追加する');

  // step 7-1: 最終出力の確かめ
  r = spawnSync(process.execPath, [path.join(scripts, 'check-final-outputs.mjs'), skillMd, '.', `アプリのリポジトリのパス=${repo}`], { encoding: 'utf8' });
  assert.equal(r.status, 0, `最終出力の表のとおり(${r.stderr})`);

  // step 6-1: 使う人がすることの枠
  for (const [platform, want] of [['windows', `explorer "${envFile.replace(/\//g, '\\')}"`], ['mac', `open '${envFile}'`], ['linux-gui', `xdg-open '${envFile}'`]]) {
    r = run('show-password-places.mjs', [tmp, repo, '--platform', platform]);
    assert.equal(r.status, 0, `show-password-places.mjs は 0(${platform})`);
    assert.ok(r.stdout.startsWith('━━ ここから、あなたがすること ━━') && r.stdout.includes(want), `${platform} の開くコマンドは ${want}`);
    assert.ok(r.stdout.includes(`パスワードが書いてあるファイル: ${path.join(repo, 'docs', '利用者.md')}`) && r.stdout.includes(`| TEN_A | ${written.passwordLines.TEN_A} | 6 |`), `${platform} の枠は、パスワードのファイルを 1 回だけ出し、行の番号の表を持つ`);
    assert.ok(!leaks(r), `${platform} の枠は、パスワードの字を持たない`);
  }
  assert.ok(run('show-password-places.mjs', [tmp, repo, '--platform', 'mac']).stdout.includes('スマート引用符'), 'macOS では、スマート引用符の注意を添える');
  r = run('show-password-places.mjs', [tmp, repo, '--platform', 'none']);
  assert.ok(!r.stdout.includes('開くコマンド:') && r.stdout.includes('画面のない環境'),'画面のない環境は、コマンドを出さずにパスだけを出す');
  // WSL は、Windows の形のパス(\\ で始まる)を ' で囲む
  assert.equal(openCommand('wsl', '/work/u/b.env', () => { throw new Error('wslpath がない'); }), "explorer.exe '/work/u/b.env'", '変換の関数が失敗したとき(wslpath がないときなど)は、パスをそのまま使う(どの PC で流しても同じ結果になるように、必ず失敗する関数を渡して確かめる)');
  assert.ok(run('show-password-places.mjs', [tmp, repo, '--platform', 'mac']).stdout.includes("値に空白か # があるときは、値を ' で囲んでください"), '枠は、空白か # を持つ値を \' で囲む注意を持つ');
  assert.equal(openCommand('wsl', '/work/u/a.env', () =>'\\\\wsl.localhost\\Ubuntu\\work\\u\\a.env'), "explorer.exe '\\\\wsl.localhost\\Ubuntu\\work\\u\\a.env'", 'WSL は、wslpath -w の形を \' で囲む');
  assert.equal(openCommand('mac', "/a/b'c"), "open '/a/b'\\''c'", '\' を持つパスは \'\\\'\' にする');
  const list = JSON.parse(fs.readFileSync(path.join(tmp, '利用者の一覧.json'), 'utf8'));
  const gone = placesText({ ...list, users: list.users.map((u) => ({ ...u, password: { path: 'docs/ない.md', line: 3 } })) }, written, repo, 'mac');
  assert.ok(gone.includes('見つからない') && !gone.includes("open '" + path.join(repo, 'docs', 'ない.md')), 'ないファイルは、コマンドを出さずに「見つからない」と出す');
  const noPw = placesText({ ...list, users: list.users.map((u) => ({ ...u, password: null })) }, written, repo, 'mac');
  assert.ok(noPw.includes('アプリの管理者に確かめてから書く'), 'パスワードがリポジトリにないときは、管理者に確かめるように出す');

  // users.env が既にあるときは、開かず、書かず、追加する行を出す。git の除外は追加しない
  const before = fs.readFileSync(envFile);
  r = run('write-users-env.mjs', [tmp, repo]);
  assert.ok(r.status === 0 && r.stdout.includes('既にあるので、開かず、書かなかった') && r.stdout.includes('E2E_USER_TEN_A_ID=ten-a'), `既にあるときは書かずに追加する行を出す(${r.stdout})`);
  assert.ok(fs.readFileSync(envFile).equals(before), '既にある users.env の中身は変わらない');
  assert.ok(r.stdout.includes('既にあるので、追加しなかった'), 'git の除外が既にあるときは追加しない');
  assert.equal(fs.readFileSync(path.join(repo, '.git', 'info', 'exclude'), 'utf8').split('\n').filter((l) => l === 'e2e/secrets/').length, 1, 'git の除外の行は 1 つだけ');
  r = run('show-password-places.mjs', [tmp, repo, '--platform', 'mac']);
  assert.ok(r.stdout.includes('先に追加してから書く') && r.stdout.includes('E2E_USER_TEN_A_2_ID=ten_a') && r.stdout.includes('| TEN_A | E2E_USER_TEN_A_PASSWORD | 6 |'), `users.env が前からあったときは、枠に追加する行と変数の名前を出す(${r.stdout})`);

  // .gitignore の *.env で users.env が除外されていても、e2e/secrets/ のフォルダが除外されていなければ、行を追加する
  const envIgnored = path.join(root, 'env-ignored');
  fs.mkdirSync(envIgnored);
  spawnSync('git', ['init', '-q', envIgnored]);
  fs.writeFileSync(path.join(envIgnored, '.gitignore'), '*.env\n');
  r = run('inspect-target.mjs', [envIgnored, tmp]);
  assert.equal(JSON.parse(r.stdout).ignored, false, '*.env の規則だけでは、e2e/secrets/ が除外されているとしない');

  // git のリポジトリでないときは、止めずに、追加しなかったことを出す
  const plain = path.join(root, 'plain');
  fs.mkdirSync(plain);
  r = run('inspect-target.mjs', [plain, tmp]);
  assert.equal(JSON.parse(r.stdout).inGit, false, 'git のリポジトリの外を見分ける');
  r = run('write-users-env.mjs', [tmp, plain]);
  assert.ok(r.status === 0 && r.stdout.includes('git のリポジトリの外なので'), `git のリポジトリの外では、止めずに追加しなかったことを出す(${r.stderr})`);
  assert.equal(run('inspect-target.mjs', []).status, 2, '引数がないときは 2');
  console.log('flow.test.mjs: すべて合格');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
