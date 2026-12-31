#!/usr/bin/env node
// 目的: 架空のアプリのリポジトリで、step 3-2 から 7-1 のスクリプト(inspect-target.mjs、list-account-files.mjs、read-masked.mjs、決まり/check-users.sql、write-users-env.mjs、決まり/check-written-files.sql、check-final-outputs.mjs、show-password-places.mjs)を順に流し、書く先の調べ、利用者の結果の確かめ(形と引用の行の確かめ、呼び名の重なり、宣言したファイルの外の行、passwords が指す利用者、「決まらない」)、users.env の書き方(ないときだけ書き、権限 600、PASSWORD は空、既にあるときは書かない)、git の除外の 1 行、ユーザーがすることの枠(環境ごとの開くコマンドと囲み方、Windows の \\ の区切り、ないファイル、画面のない環境、表、users.env が前からあったときの追加する行)と、*.env の規則だけでは e2e/secrets/ が除外されているとしないことを確かめる。同じ ID で呼び名が違う 2 行が users.env の 2 組になること、Markdown の表で ID がセルの字と完全に同じか・呼び名が呼び名の欄の見出しの位置のセルの字か・根拠のパスが読むファイルの一覧にあるかの確かめ、step 4-1 の 1 人 1 行の表、secrets/ の権限 700、値を ' で囲む注意、wslpath がないときのパスも確かめる。どの出力も、架空のパスワードの字を持たないことも確かめる
// 引数: なし
// 読むもの: 1 つ上の scripts/ のスクリプトと、スキルの SKILL.md、assets/users.env.template、references/利用者の結果.schema.json、references/利用者の結果.つながり.json と、確かめる.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { fillTemplate } from '../write-users-env.mjs';
import { openCommand, placesText } from '../show-password-places.mjs';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, '最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

// Ajv を使うスクリプトを通るので、Ajv 一式がそろわないときは飛ばす
test('step 3-2 から 7-1 のスクリプトを順に流した動き', { skip: AJV_SKIP }, () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const scripts = path.join(here, '..');
  const skillMd = path.join(here, '..', '..', 'SKILL.md');
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'users-flow-test-'));
  const run = (name, args) => spawnSync(process.execPath, [path.join(scripts, name), ...args], { encoding: 'utf8' });
  // パスワードの欄に置く、計算して作った架空の字。どの出力にも出ないことを確かめる
  const PASSWORDS = ['A', 'B', 'X', 'C'].map((k) => createHash('sha256').update(`users-flow ${k}`).digest('hex').slice(0, 16));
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

    // step 3-3 から 3-5: 読むファイルを選び、伏せて読む
    r = run('list-account-files.mjs', [repo, path.join(repo, 'e2e'), '--out', tmp]);
    assert.equal(r.status, 0, `list-account-files.mjs は 0(${r.stderr})`);
    const files = JSON.parse(r.stdout).files;
    assert.ok(files.includes('docs/利用者.md') && files.includes('db/seed.sql'), '利用者の表と seed を読むファイルに選ぶ');
    r = run('../../共通/scripts/read-masked.mjs', ['--out', tmp, ...files.map((f) => path.join(repo, f))]);
    assert.equal(r.status, 0, `read-masked.mjs は 0(${r.stderr})`);
    const masked = r.stdout.trim().split('\n').map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    assert.ok(!PASSWORDS.some((p) => masked.includes(p)) && masked.includes('<パスワードの字>'), '伏せて読んだ中身は、パスワードの字を持たない');
    assert.ok(masked.includes("VALUES ('extra-user', '<パスワードの字>')"), '1 行の INSERT は、パスワードの列と同じ位置の値を伏せ、ID の値は伏せない');

    // step 3-6: 実行者が決めた結果を確かめる
    const DOC = 'docs/利用者.md';
    const ev = (line, quote, file = DOC) => ({ path: file, line, quote });
    const user = (line, idQuote, roleQuote, file = DOC) => ({ path: file, line, idQuote, roleQuote });
    // 利用者の行の根拠と、その利用者のパスワードを見る行の根拠
    const pw = (userLine, userIdQuote, e) => ({ userPath: DOC, userLine, userIdQuote, ...e });
    const result = {
      declared: [ev(2, 'ログインに使う利用者は、この表に載っているものだけです。')],
      users: [user(6, 'ten-a', '店長A'), user(7, 'ten_a', '店長B')],
      roleColumns: [ev(4, '呼び名')],
      passwords: [pw(6, 'ten-a', ev(6, '| ten-a | 店長A |')), pw(7, 'ten_a', ev(7, '| ten_a | 店長B |'))],
      outside: [ev(1, 'extra-user', 'db/seed.sql')],
      undecided: [],
    };
    const resultFile = path.join(tmp, '利用者の結果.json');
    const checkWritten = (dir) => run('../../共通/scripts/shared/書き出す.mjs', ['決まり/check-written-files.sql', '--形', '書いた=../references/書いた結果.schema.json:2', '--事実', 'inspect-target.mjs', `repo:=${dir}`, `書いた=${path.join(tmp, '書いた結果.json')}`]);
    const check = (res) => { fs.writeFileSync(resultFile, JSON.stringify(res)); return run('../../共通/scripts/shared/書き出す.mjs', ['決まり/check-users.sql', '--形', '一覧=../references/読むファイルの一覧.schema.json:2', '--事実', 'list-account-files.mjs', `結果=${resultFile}`, `repo:=${repo}`, `一覧=${path.join(tmp, '読むファイルの一覧.json')}`, `先:=${path.join(tmp, '利用者の一覧.json')}`]); };
    const show = () => run('../../共通/scripts/shared/書き出す.mjs', ['決まり/show-users.sql', ...[['書く先', '書く先'], ['利用者', '利用者の一覧'], ['一覧', '読むファイルの一覧']].flatMap(([k, f]) => ['--形', `${k}=../references/${f}.schema.json:2`]), ...[['書く先', '書く先'], ['利用者', '利用者の一覧'], ['一覧', '読むファイルの一覧']].map(([k, f]) => `${k}=${path.join(tmp, `${f}.json`)}`)]);
    const [u1, u2] = result.users;
    const [p1, p2] = result.passwords;
    fs.writeFileSync(path.join(repo, 'docs', '読まない.md'), '| ten-a | 店長A |\n');
    // JSON の欄の場所(JSON ポインタ)を、欄の名前から組み立てる。users の下の場所をそのまま書くと、macOS の個人のフォルダのパスを探す検査が、パスと読み違えるため
    const jsonPointer = (...keys) => keys.map((k) => `/${k}`).join('');
    // [確かめること, 結果の変える欄, 標準エラーが持つ字]
    const wrong = [
      ['呼び名が重なる', { users: [u1, user(6, 'ten-a', '店長A')], passwords: [] }, '呼び名「店長A」を'],
      ['呼び名の欄のセルの字と違う', { users: [u1, user(7, 'ten_a', '店長')] }, '見出し「呼び名」の位置のセルの字「店長B」と同じでない'],
      ['ほかの欄(権限の欄)の字を呼び名にする', { users: [u1, user(7, 'ten_a', 'viewer')] }, '見出し「呼び名」の位置のセルの字'],
      ['表の行で roleColumns がない', { roleColumns: [] }, '/users/1: Markdown の表の行なのに'],
      ['見出しの字のセルがない', { roleColumns: [ev(4, '呼び')] }, '/roleColumns/0/quote: docs/利用者.md:4 の行に、見出し「呼び」のセルがない'],
      ['ID がセルの字の一部だけ', { users: [user(6, 'ten', '店長A'), u2] }, 'セルの字と完全に同じでない'],
      ['読むファイルの一覧にないファイル', { declared: [], outside: [], users: [user(1, 'ten-a', '店長A', 'docs/読まない.md'), u2] }, 'docs/読まない.md は、読むファイルの一覧(step 3-3)にない'],
      ['パスワードのない行を、パスワードを見る行にする', { passwords: [p1, pw(7, 'ten_a', ev(4, '| ログイン名 |'))] }, '/passwords/1: docs/利用者.md:4 の伏せたあとの字は <パスワードの字> を持たない'],
      ['宣言したファイルの外の行を users に書く', { users: [u1, u2, user(1, 'extra-user', 'users', 'db/seed.sql')] }, '宣言したファイル docs/利用者.md の外の行'],
      ['ID がほかの語の一部', { declared: [], outside: [], users: [u1, u2, user(1, 'extra', 'users', 'db/seed.sql')] }, 'ほかの語の一部になっている'],
      ['別の表の見出しの行を書く', { roleColumns: [ev(2, 'ログイン')] }, '同じ表の見出しの行の件が roleColumns にない'],
      ['同じ表の見出しの件が 2 件', { roleColumns: [ev(4, '呼び名'), ev(4, '権限')] }, '/roleColumns/1: docs/利用者.md:4 は、利用者の行と同じ表の見出しの行でないか、同じ表の 2 件目'],
      ['passwords の利用者がいない', { passwords: [p1, { ...p2, userLine: 6 }] }, '/passwords/1: docs/利用者.md:6 の「ten_a」の利用者が users にない'],
      ['同じ利用者の passwords が 2 件', { passwords: [p1, p1] }, '/passwords/1: docs/利用者.md:6 の「ten-a」の件が 2 件以上ある'],
      ['引用が伏せたあとの行にない', { users: [user(7, 'ten-a', '店長A'), u2] }, `${jsonPointer('users', 0, 'idQuote')}: docs/利用者.md の 7 行目の伏せたあとの字に`],
      ['利用者が 0 人', { users: [], roleColumns: [], passwords: [] }, '利用者が 0 人'],
      ['outside が配列でない', { outside: {} }, '/outside: 配列でない'],
      ['undecided が配列でない', { undecided: null }, '/undecided: 配列でない'],
    ];
    for (const [what, change, want] of wrong) {
      r = check({ ...result, ...change });
      assert.ok(r.status === 1 && r.stderr.includes(want) && r.stderr.includes('理由: ') && r.stderr.includes('ユーザーが次にすること: '), `${what}ときは 1 で、理由と次にすることを出す(${r.status} ${r.stderr})`);
      assert.ok(!leaks(r), `${what}ときの出力は、パスワードの字を持たない`);
    }
    fs.rmSync(path.join(repo, 'docs', '読まない.md'));
    // 「決まらない」の行があるときは、直して流し直さないように、ほかの外れがあっても 5 で終わる
    r = check({ ...result, passwords: [p1, { ...p2, userLine: 6 }], undecided: [{ question: '問い 4', ...ev(6, '| ten-a |') }] });
    assert.ok(r.status === 5 && r.stderr.includes('問い 4が「決まらない」') && r.stderr.includes('理由: 「決まらない」の行がある(問い 4 docs/利用者.md:6)'), `「決まらない」の行があると 5(${r.status} ${r.stderr})`);
    // V: 同じ ID で呼び名が違う 2 行は、2 件として通り、users.env に 2 組(名前の 2 つ目に _2)を書く
    const twoRoles = { ...result, users: [u1, user(8, 'ten-a', '南店の店長')], passwords: [p1, pw(8, 'ten-a', ev(8, '| ten-a | 南店の店長 |'))] };
    r = check(twoRoles);
    assert.equal(r.status, 0, `同じ ID で呼び名が違う 2 行は通る(${r.stderr})`);
    const two = fillTemplate(fs.readFileSync(path.join(scripts, '..', 'assets', 'users.env.template'), 'utf8'), JSON.parse(fs.readFileSync(path.join(tmp, '利用者の一覧.json'), 'utf8'))).text;
    for (const s of ['E2E_USER_TEN_A_ID=ten-a', 'E2E_USER_TEN_A_ROLE=店長A', 'E2E_USER_TEN_A_2_ID=ten-a', 'E2E_USER_TEN_A_2_ROLE=南店の店長']) assert.ok(two.includes(s), `同じ ID で呼び名が違う 2 行は、users.env の 2 組になる(${s})`);
    // リンクを通ったパスで実行しても、同じように動く(何もせずに 0 で終わらない)
    // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
    fs.symlinkSync(path.join(scripts, '..', '..'), path.join(root, 'linked-skills'));
    const linked = path.join(root, 'linked-skills', 'generating-e2e-users-template', 'scripts');
    for (const [name, ...rest] of [['inspect-target.mjs'], ['list-account-files.mjs'], ['../../共通/scripts/shared/書き出す.mjs', '決まり/check-users.sql'], ['../../共通/scripts/shared/書き出す.mjs', '決まり/show-users.sql'], ['write-users-env.mjs'], ['show-password-places.mjs']]) assert.equal(spawnSync(process.execPath, [path.join(linked, name), ...rest], { encoding: 'utf8' }).status, 2, `リンクを通ったパスで ${name} を引数なしで実行すると 2`);
    r = check(result);
    assert.equal(r.status, 0, `確かめに合う結果は 0(${r.stderr})`);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, '利用者の一覧.json'), 'utf8')).users.map((u) => u.name), ['TEN_A', 'TEN_A_2'], 'users.env の名前は ID から作り、同じ名前の 2 つ目から _2 を加える');

    // 形と引用の行の確かめ
    {
      const refs = path.join(scripts, '..', 'references');
      const both = (res) => {
        fs.writeFileSync(resultFile, JSON.stringify(res));
        return [run('../../共通/scripts/shared/確かめる.mjs', ['形', path.join(refs, '利用者の結果.schema.json'), resultFile]), run('../../共通/scripts/shared/確かめる.mjs', ['つながり', path.join(refs, '利用者の結果.つながり.json'), resultFile, repo])];
      };
      assert.deepEqual(both(result).map((x) => x.status), [0, 0], '確かめに合う結果は、形も引用の行も 0');
      for (const bad of ['/etc/a.md', 'C:/a.md', '../a.md', 'e2e/secrets/users.env', 'app/.env.local', '\\\\host\\a']) assert.equal(both({ ...result, users: [{ ...u1, path: bad }, u2] })[0].status, 1, `根拠のパス ${bad} は、形の確かめで 1`);
      assert.equal(both({ ...result, passwords: [{ ...p1, quote: '| <パスワードの字> |' }] })[0].status, 1, '伏せた字を持つ引用は、形の確かめで 1');
      assert.equal(both({ ...result, undecided: [{ question: '問い 6', ...ev(6, 'ten-a') }] })[0].status, 1, '問い 1 から問い 5 でない question は、形の確かめで 1');
      const links = both({ ...result, passwords: [{ ...p1, quote: '| ten-a | 店長Z |' }] })[1];
      assert.ok(links.status === 1 && links.stderr.includes('/passwords/0/quote') && !leaks(links), `行にない引用は、引用の行の確かめで 1 で、出力はパスワードの字を持たない(${links.stderr})`);
    }

    // step 4-1: 表示
    r = show();
    assert.equal(r.status, 0, `決まり/show-users.sql は 0(${r.stderr})`);
    for (const s of [`書く先: ${target.usersEnv}`, '- users.env: ない(書く)', `- git の除外の e2e/secrets/: ない(${target.excludeFile} に e2e/secrets/ の 1 行を追加する)`, '根拠のファイル: docs/利用者.md', 'パスワードのファイル: docs/利用者.md', '| 名前 | ID | 呼び名 | 根拠の行 | パスワードを見る行 |', '| TEN_A_2 | ten_a | 店長B | 7 | 7 |', '- extra-user: db/seed.sql:1']) assert.ok(r.stdout.includes(s), `step 4-1 の表示が「${s}」を持つ`);
    assert.equal(r.stdout.split('docs/利用者.md').length - 1, 3, 'step 4-1 の表示は、根拠とパスワードのファイルのパスを表の上に 1 回ずつ出し、表の行で繰り返さない(宣言したファイルの行を含めて 3 回)');

    // 上限を超えて選ばなかったファイルがあるときは、件数を表示に出す
    const listFile = path.join(tmp, '読むファイルの一覧.json');
    const listText = fs.readFileSync(listFile, 'utf8');
    assert.ok(!r.stdout.includes('選ばなかったファイル'), '選ばなかったファイルがないときは、件数の行を出さない');
    fs.writeFileSync(listFile, JSON.stringify({ files, notSelected: ['docs/a.md', 'docs/b.md'].map((p) => ({ path: p, bytes: 1, score: 3, reason: '上限を超える' })) }));
    r = show();
    assert.ok(r.status === 0 && r.stdout.includes(`読むファイル: ${files.length} 件(選ばなかったファイル: 2 件。上限の 30 件か 300 KB を超えた`), `選ばなかったファイルの件数を出す(${r.stdout})`);
    fs.writeFileSync(listFile, listText);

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
    const passwordLineOf = (name) => written.passwordLines.find((p) => p.name === name).line;
    assert.equal(env.split('\n')[passwordLineOf('TEN_A') - 1], 'E2E_USER_TEN_A_PASSWORD=', '書いた結果の行の番号が、PASSWORD の行を指す');
    const exclude = fs.readFileSync(path.join(repo, '.git', 'info', 'exclude'), 'utf8');
    assert.ok(exclude.split('\n').includes('e2e/secrets/'), 'git の除外に e2e/secrets/ の 1 行を追加する');

    // step 5-2: 書いたファイルの確かめ
    r = checkWritten(repo);
    assert.equal(r.status, 0, `書いたファイルは確かめに合う(${r.stderr})`);

    // step 7-1: 最終出力の確かめ
    r = finalCheck(undefined, skillMd, '.', `アプリのリポジトリのパス=${repo}`, `git の除外のファイルのパス=${target.excludeFile}`, `ツールのフォルダのパス=${path.join(scripts, '..', '.tools')}`);
    assert.equal(r.status, 0, `最終出力の表のとおり(${r.stderr})`);

    // step 6-1: ユーザーがすることの枠
    // Windows の explorer は / の区切りを開けないので、\ の区切りのパスを期待する
    for (const [platform, want] of [['windows', `explorer "${envFile.replace(/\//g, '\\')}"`], ['mac', `open '${envFile}'`], ['linux-gui', `xdg-open '${envFile}'`]]) {
      r = run('show-password-places.mjs', [tmp, repo, '--platform', platform]);
      assert.equal(r.status, 0, `show-password-places.mjs は 0(${platform})`);
      assert.ok(r.stdout.startsWith('━━ ここから、あなたがすること ━━') && r.stdout.includes(want), `${platform} の開くコマンドは ${want}`);
      assert.ok(r.stdout.includes(`パスワードが書いてあるファイル: ${path.join(repo, 'docs', '利用者.md')}`) && r.stdout.includes(`| TEN_A | ${passwordLineOf('TEN_A')} | 6 |`), `${platform} の枠は、パスワードのファイルを 1 回だけ出し、行の番号の表を持つ`);
      assert.ok(!leaks(r), `${platform} の枠は、パスワードの字を持たない`);
    }
    assert.ok(run('show-password-places.mjs', [tmp, repo, '--platform', 'mac']).stdout.includes('スマート引用符'), 'macOS では、スマート引用符の注意を添える');
    r = run('show-password-places.mjs', [tmp, repo, '--platform', 'none']);
    assert.ok(!r.stdout.includes('開くコマンド:') && r.stdout.includes('画面か xdg-open のない環境'),'画面のない環境は、コマンドを出さずにパスだけを出す');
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
    for (const s of ['permissions.deny の Read', '自分でファイルを開く読み取りには効かない', 'サンドボックスを有効にし', 'スキルは、この設定を書き換えない']) assert.ok(noPw.includes(s), `枠は、秘密のファイルを AI に読ませない設定の案内「${s}」を持つ`);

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

    // git のルートの下のフォルダのアプリでも、足した行が e2e/secrets/ に当たり、2 回流しても 1 行だけになる
    const mono = path.join(root, 'mono');
    const shop = path.join(mono, 'apps', 'shop[1]');
    fs.mkdirSync(shop, { recursive: true });
    spawnSync('git', ['init', '-q', mono]);
    for (let i = 0; i < 2; i += 1) assert.equal(run('write-users-env.mjs', [tmp, shop]).status, 0, 'git のルートの下のアプリでも 0');
    r = checkWritten(shop);
    assert.equal(r.status, 0, `git のルートの下のアプリでも、除外に当たる(${r.stderr})`);
    assert.equal(fs.readFileSync(path.join(mono, '.git', 'info', 'exclude'), 'utf8').split('\n').filter((l) => l.endsWith('e2e/secrets/')).length, 1, '除外の行は 1 つだけ');

    // git のリポジトリでないときは、止めずに、追加しなかったことを出す
    const plain = path.join(root, 'plain');
    fs.mkdirSync(plain);
    r = run('inspect-target.mjs', [plain, tmp]);
    assert.equal(JSON.parse(r.stdout).inGit, false, 'git のリポジトリの外を見分ける');
    r = run('write-users-env.mjs', [tmp, plain]);
    assert.ok(r.status === 0 && r.stdout.includes('git のリポジトリの外なので'), `git のリポジトリの外では、止めずに追加しなかったことを出す(${r.stderr})`);
    assert.equal(run('inspect-target.mjs', []).status, 2, '引数がないときは 2');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
