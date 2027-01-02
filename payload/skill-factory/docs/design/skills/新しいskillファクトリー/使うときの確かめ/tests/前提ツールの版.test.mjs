#!/usr/bin/env node
// 目的: check-tools.mjs が、ある、ない、版違いの 3 つの状態を見分け、OS ごとのコマンドと、質問に追加する文と、終了コードを正しく出すかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { baseCommand, hasCommand, installCommands, questionNotes, readTools, sharedTools } from '../確かめる.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '確かめる.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-tools-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 共有の置き場がない PC の動きを確かめるテストが、この PC の共有の置き場を読まないようにする
process.env.SKILL_TOOLS_SHARED = path.join(tmp, '共有の置き場なし');

const HEAD = '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル | そのツールのコマンドを実行する step |\n|---|---|---|---|---|\n';
const BASE = '| node | 前提 | なし | なし | 1-2 |\n| npm | 前提 | なし | なし | 1-4 |\n';
const own = (name, version, file) => `| ${name} | スキルごとのツール | ${version} | ${file} | 2-1 |\n`;
const doc = (rows) => `# 題\n\n${HEAD}${rows}\n## phase 1 準備\n\n| x | 前提 | なし | なし | 1 |\n`;
let count = 0;
function skill(rows, seed) {
  const dir = path.join(tmp, `s${count += 1}`);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), doc(rows));
  if (seed) fs.writeFileSync(path.join(dir, 'assets', 'tools.package.json'), JSON.stringify(seed));
  return dir;
}
function put(dir, name, version, file, body = '') {
  const at = path.join(dir, '.tools', 'node_modules', name);
  fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true });
  fs.writeFileSync(path.join(at, file), body);
  fs.writeFileSync(path.join(at, 'package.json'), JSON.stringify({ name, version, main: file }));
}
const run = (...args) => spawnSync(process.execPath, [SCRIPT, '前提ツール', ...args], { encoding: 'utf8' });

test('ある、ない、版違いの 3 つの状態と、ツールのフォルダのパス', () => {
  const dir = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`'));
  let r = run(dir);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, `ツールのフォルダ: ${dir}/.tools\n不足しているツール: ajv\n質問に追加する文: なし\n`);
  assert.equal(fs.existsSync(path.join(dir, '.tools')), false, '確かめるだけのときは、フォルダを作らない');
  put(dir, 'ajv', '8.19.0', 'dist/ajv.js');
  assert.equal(run(dir).status, 1, '版が違う');
  put(dir, 'ajv', '8.20.0', 'dist/ajv.js');
  r = run(dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^ツールのフォルダ: .*\/\.tools\n不足しているツール: なし\n/);
  fs.rmSync(path.join(dir, '.tools/node_modules/ajv/dist/ajv.js'));
  assert.equal(run(dir).status, 1, '版は合うが、有無を見るファイルがない');
});

test('シンボリックリンクの先の実体のフォルダを使う', () => {
  const dir = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`'));
  const link = path.join(tmp, 'link');
  fs.symlinkSync(dir, link, 'junction');
  assert.match(run(link).stdout, new RegExp(`^ツールのフォルダ: ${dir}/\\.tools\n`));
});

test('有無を見るファイルが 2 つある行は、どちらかがあればよい', () => {
  const dir = skill(BASE + own('hugo-extended', '0.172.2', '`bin/hugo`(Windows は `bin/hugo.exe`)'));
  put(dir, 'hugo-extended', '0.172.2', 'bin/hugo.exe');
  assert.equal(run(dir).status, 0);
});

test('--prepare は、フォルダと .gitignore を作り、コマンドを出す', () => {
  const dir = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`') + own('ajv-formats', '3.0.1', '`dist/index.js`'));
  const r = run(dir, '--prepare');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, `1. npm install --prefix "${dir}/.tools" ajv@8.20.0 ajv-formats@3.0.1\n`);
  assert.equal(fs.readFileSync(path.join(dir, '.tools/.gitignore'), 'utf8'), '*\n');
  assert.equal(fs.existsSync(path.join(dir, '.tools/package.json')), false);
});

test('--prepare は、assets/tools.package.json を、前に入れたツールの行を残して書く', () => {
  const dir = skill(BASE + own('hugo-extended', '0.172.2', '`bin/hugo`'), { allowScripts: { 'hugo-extended': true } });
  fs.mkdirSync(path.join(dir, '.tools'));
  fs.writeFileSync(path.join(dir, '.tools/package.json'), '{"dependencies":{"ajv":"^8.20.0"}}');
  assert.equal(run(dir, '--prepare').status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.tools/package.json'), 'utf8')), { dependencies: { ajv: '^8.20.0' }, allowScripts: { 'hugo-extended': true } });
});

test('--prepare は、フォルダを作れないときに 2 で止まる', () => {
  const dir = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`'));
  fs.writeFileSync(path.join(dir, '.tools'), '');
  const r = run(dir, '--prepare');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: ツールのフォルダを作れない.*ユーザーが次にすること: .*に書けるかを確かめてから/);
});

test('--installed は、足りないツールの名前を理由に出す', () => {
  const dir = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`'));
  const r = run(dir, '--installed');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: ajv をインストールできなかった。ユーザーが次にすること: 自分でインストールしてから、もう一度実行する\n');
  put(dir, 'ajv', '8.20.0', 'dist/ajv.js');
  assert.equal(run(dir, '--installed').status, 0);
});

const PW = own('playwright', '1.65.1', '`index.js`');
const BC = own('@playwright/browser-chromium', '1.65.1', 'install.js');

test('playwright は、ブラウザの本体があるときだけ、あるとする', () => {
  const dir = skill(BASE + PW);
  const exe = path.join(dir, 'chrome');
  put(dir, 'playwright', '1.65.1', 'index.js', `module.exports={chromium:{executablePath:()=>${JSON.stringify(exe)}}}`);
  assert.equal(run(dir).status, 1);
  fs.writeFileSync(exe, '');
  assert.equal(run(dir).status, 0);
});

test('@playwright/browser-chromium は、ヘッドレス版も見る。足りないと、--installed が承認のコマンドを出して 3、--installed-again が 1', () => {
  const dir = skill(BASE + PW + BC);
  const [exe, shell] = ['chrome', 'shell'].map((n) => path.join(dir, n));
  put(dir, 'playwright', '1.65.1', 'index.js', `module.exports={chromium:{executablePath:()=>${JSON.stringify(exe)}}}`);
  put(dir, 'playwright-core', '1.65.1', 'lib/coreBundle.js', `module.exports={registry:{registry:{findExecutable:()=>({executablePath:()=>${JSON.stringify(shell)}})}}}`);
  put(dir, '@playwright/browser-chromium', '1.65.1', 'install.js');
  fs.writeFileSync(exe, '');
  assert.match(run(dir).stdout, /不足しているツール: @playwright\/browser-chromium\n質問に追加する文: npm が @playwright\/browser-chromium の install script/);
  const r = run(dir, '--installed');
  assert.equal(r.status, 3);
  const tail = `@playwright/browser-chromium --prefix "${dir}/.tools" --cache "${dir}/.tools/.npm-cache"`;
  for (const c of ['npm install-scripts approve', 'npm approve-scripts', 'npm rebuild']) assert.ok(r.stdout.includes(`${c} ${tail}`), c);
  assert.equal(run(dir, '--installed-again').status, 1);
  fs.writeFileSync(shell, '');
  assert.equal(run(dir, '--installed').status, 0);
});

const plan = (rows, names, platform, skillText = '') => {
  const all = readTools(doc(rows));
  return { all, missing: all.filter((t) => names.includes(t.name)), tools: '/t/.tools', platform, skillText };
};

test('OS ごとの前提のコマンドを先に出し、同じコマンドは 1 回にする', () => {
  const rows = `${BASE}| git | 前提 | なし | なし | 3-1 |\n${own('ajv', '8.20.0', '`dist/ajv.js`')}`;
  const names = ['node', 'npm', 'git', 'ajv'];
  const npm = 'npm install --prefix "/t/.tools" ajv@8.20.0';
  for (const p of ['darwin', 'linux']) assert.deepEqual(installCommands(plan(rows, names, p)), ['brew --version && brew install node', 'brew --version && brew install git', npm]);
  assert.deepEqual(installCommands(plan(rows, names, 'win32')), ['winget install OpenJS.NodeJS.LTS', 'winget install Git.Git', npm]);
  assert.equal(baseCommand('npm', 'win32', '`winget install OpenJS.NodeJS` で入れて'), 'winget install OpenJS.NodeJS');
  assert.throws(() => installCommands(plan(rows, names, 'freebsd')), /OS を見分けられない/);
  assert.deepEqual(installCommands(plan(rows, ['ajv'], 'freebsd')), [npm], '前提がそろっていれば、OS を問わない');
});

test('ブラウザの取得と、npm のキャッシュの置き場', () => {
  assert.deepEqual(installCommands(plan(BASE + PW, ['playwright'], 'linux')), ['npm install --prefix "/t/.tools" playwright@1.65.1 && node "/t/.tools/node_modules/playwright/cli.js" install chromium']);
  assert.deepEqual(installCommands(plan(BASE + PW + BC, ['playwright'], 'linux')), ['npm install --prefix "/t/.tools" playwright@1.65.1 --cache "/t/.tools/.npm-cache" --save-exact']);
  const dm = own('@google/design.md', '0.5.0', 'dist/index.js') + own('ajv', '8.20.0', 'dist/ajv.js');
  assert.deepEqual(installCommands(plan(BASE + dm, ['ajv'], 'linux')), ['npm install --prefix "/t/.tools" ajv@8.20.0 --cache "/t/.tools/.npm-cache"']);
});

test('質問に追加する文は、ブラウザの置き場と、管理者の権限を求めるコマンドを持つ', () => {
  assert.equal(questionNotes(plan(BASE + PW, ['npm'], 'darwin')), '');
  assert.equal(questionNotes(plan(BASE + PW, ['npm'], 'win32')), '`winget install OpenJS.NodeJS.LTS` は、管理者の権限を求めます。');
  assert.match(questionNotes(plan(BASE + PW, ['playwright'], 'darwin')), /ms-playwright\/\)に、chromium の本体も取得します。$/);
});

test('Windows の npm は、PATH の npm.cmd で見る。ほかは、版を出すコマンドで見る', () => {
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  assert.equal(hasCommand('npm', 'win32', { PATH: bin }), false);
  fs.writeFileSync(path.join(bin, 'npm.cmd'), '');
  assert.equal(hasCommand('npm', 'win32', { Path: `;${bin}` }), true);
  assert.equal(hasCommand('ない-コマンド'), false);
});

test('引数の誤りと、読めない SKILL.md と、表のない SKILL.md は 2', () => {
  const dir = skill('');
  for (const args of [[], [dir, '--x'], [path.join(tmp, 'ない')], [dir]]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^理由: .+ユーザーが次にすること: .+/);
  }
});

test('共有の置き場があるときは、.tools/node_modules をリンクにし、npm のコマンドを出さない', () => {
  const shared = path.join(tmp, 'shared');
  const at = path.join(shared, 'node_modules', 'ajv');
  fs.mkdirSync(path.join(at, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(at, 'dist', 'ajv.js'), '');
  fs.writeFileSync(path.join(at, 'package.json'), JSON.stringify({ name: 'ajv', version: '8.20.0' }));
  const env = { ...process.env, SKILL_TOOLS_SHARED: shared };
  assert.equal(sharedTools(env), shared.split(path.sep).join('/'));
  assert.equal(sharedTools({ SKILL_TOOLS_SHARED: path.join(tmp, 'ない') }), null);
  const runShared = (...args) => spawnSync(process.execPath, [SCRIPT, '前提ツール', ...args], { encoding: 'utf8', env });

  const ok = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`'));
  const r = runShared(ok);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /不足しているツール: なし/);
  assert.equal(fs.realpathSync(path.join(ok, '.tools', 'node_modules')), fs.realpathSync(path.join(shared, 'node_modules')));
  assert.equal(fs.readFileSync(path.join(ok, '.tools', '.gitignore'), 'utf8'), '*\n');
  const p = runShared(ok, '--prepare');
  assert.equal(p.status, 0);
  assert.equal(p.stdout, '');

  // 共有の置き場にないツールと、版が違うツールは、npm のコマンドを出さずに 2 で止まる
  const lack = skill(BASE + own('ajv', '8.20.0', '`dist/ajv.js`') + own('mustache', '4.2.0', 'mustache.js'));
  for (const mode of [[], ['--prepare']]) {
    const m = runShared(lack, ...mode);
    assert.equal(m.status, 2);
    assert.match(m.stderr, /理由: mustache が、この PC のツールの共有の置き場 .* にないか、版が違う。ユーザーが次にすること: .*flake\.nix に宣言して適用する/);
    assert.doesNotMatch(m.stdout, /npm install/);
  }

  // 前に npm で入れた .tools/node_modules は、リンクに替えずに、そのまま使う
  const old = skill(BASE + own('mustache', '4.2.0', 'mustache.js'));
  put(old, 'mustache', '4.2.0', 'mustache.js');
  assert.equal(runShared(old).status, 0);
  assert.equal(fs.lstatSync(path.join(old, '.tools', 'node_modules')).isSymbolicLink(), false);

  // スキルごとのツールを持たないスキルには、.tools を作らない
  const none = skill(BASE);
  assert.equal(runShared(none).status, 0);
  assert.equal(fs.existsSync(path.join(none, '.tools')), false);
});
