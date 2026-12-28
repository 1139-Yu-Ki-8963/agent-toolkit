#!/usr/bin/env node
// 目的: SKILL.md の章「## 前提ツール」の表のツールが、表の版でそろっているかを確かめ、足りないツールと、入れるコマンドを出す。インストールのコマンドは、出すだけで実行しない
// 引数: "<SKILL.md があるフォルダ>" [--prepare(ツールのフォルダを作り、入れるコマンドを出す) | --installed(入れたあとに確かめ直す) | --installed-again(追加のコマンドのあとに確かめ直す)]
// 読むもの: <SKILL.md があるフォルダ> の SKILL.md、assets/tools.package.json(あるときだけ)、.tools/ の下の、ツールの package.json と有無を見るファイル。共有の置き場(Nix がソフトを管理する PC の /run/current-system/sw/share/skill-tools。環境変数 SKILL_TOOLS_SHARED で替えられる)の node_modules
// 書くもの: --prepare のときだけ、<SKILL.md があるフォルダの実体>/.tools/ の .gitignore と、assets/tools.package.json があるときの package.json。共有の置き場があるときは、どの引数でも、.tools/ の .gitignore と、共有の置き場の node_modules へのリンク .tools/node_modules(ないときだけ)
// 終了コード: 0 はそろっている(--prepare では、コマンドを出せた)。1 は、足りないか版が違うツールがある。3 は、--installed で、追加のコマンドの実行が要る。2 は、引数の誤りか、確かめられないか、入れるコマンドを出せないか、共有の置き場があるのに、足りないか版が違うツールがある
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const OS = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' };
const BROWSER = '@playwright/browser-chromium';
const slash = (p) => p.split(path.sep).join('/');
class Stop extends Error {}
const stop = (reason, next) => { throw new Stop(`理由: ${reason}。ユーザーが次にすること: ${next}`); };
// Nix がソフトを管理する PC の、スキルごとのツールの共有の置き場。この置き場がある PC では、npm のコマンドを出さずに、この置き場だけを使う
const SHARED = '/run/current-system/sw/share/skill-tools';
export function sharedTools(env = process.env) {
  const dir = env.SKILL_TOOLS_SHARED || SHARED;
  return fs.existsSync(path.join(dir, 'node_modules')) ? slash(dir) : null;
}
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// 前提ツールの表の行を、ツール、区分、版、有無を見るファイル(どれか 1 つがあればよい)にする
export function readTools(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf('## 前提ツール');
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const rows = lines.slice(start + 1, next === -1 ? lines.length : next).filter((l) => l.startsWith('|'))
    .map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()));
  const at = rows.findIndex((r) => r.includes('ツール') && r.includes('区分'));
  if (start === -1 || at === -1) return [];
  const col = (r, name) => (r[rows[at].indexOf(name)] ?? '');
  return rows.slice(at + 1).filter((r) => ['前提', 'スキルごとのツール'].includes(col(r, '区分'))).map((r) => {
    const file = col(r, '有無を見るファイル');
    const ticks = [...file.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    return { name: col(r, 'ツール').replaceAll('`', ''), base: col(r, '区分') === '前提', version: col(r, '版'), files: ticks.length ? ticks : [file] };
  });
}

// 前提のツールは、版を出すコマンドが終了コード 0 で終わるときに、あるとする
export function hasCommand(name, platform = process.platform, env = process.env) {
  if (name === 'node') return true;
  // Windows の npm は npm.cmd で、シェルを通さずに起動できないので、PATH のフォルダにあるかで見る
  if (platform === 'win32' && name === 'npm') return (env.PATH ?? env.Path ?? '').split(';').some((d) => d && fs.existsSync(path.join(d, 'npm.cmd')));
  return spawnSync(name, [/^ff(mpeg|probe)$/.test(name) ? '-version' : '--version'], { env, stdio: 'ignore' }).status === 0;
}

export function hasPackage(tool, all, tools) {
  const modules = path.join(tools, 'node_modules');
  const dir = path.join(modules, tool.name);
  if (readJson(path.join(dir, 'package.json'))?.version !== tool.version || !tool.files.some((f) => fs.existsSync(path.join(dir, f)))) return false;
  const withBrowser = all.some((t) => t.name === BROWSER);
  if (tool.name !== BROWSER && (tool.name !== 'playwright' || withBrowser)) return true;
  // ブラウザの本体は、パッケージの外のフォルダに入るので、playwright が答えるパスにあるかを見る
  try {
    const load = createRequire(path.join(modules, 'loader.cjs'));
    const found = (p) => Boolean(p) && fs.existsSync(p);
    if (!found(load(path.join(modules, 'playwright')).chromium.executablePath())) return false;
    return tool.name !== BROWSER || found(load(path.join(modules, 'playwright-core', 'lib', 'coreBundle')).registry.registry.findExecutable('chromium-headless-shell').executablePath());
  } catch { return false; }
}

// 前提のツールを入れるコマンド。npm は node と一緒に入る
export function baseCommand(name, platform, skillText = '') {
  const pkg = { npm: 'node', ffprobe: 'ffmpeg' }[name] ?? name;
  // Windows の node の名前は、スキルの文書が書いた名前にそろえる
  const winget = { node: skillText.match(/winget install (OpenJS\.NodeJS(?:\.LTS)?)/)?.[1] ?? 'OpenJS.NodeJS.LTS', git: 'Git.Git', ffmpeg: 'Gyan.FFmpeg' }[pkg];
  if (!winget) return null;
  return platform === 'win32' ? `winget install ${winget}` : `brew --version && brew install ${pkg}`;
}

const cacheOf = (tools) => ` --cache "${tools}/.npm-cache"`;

// 足りないツールを入れるコマンドを、実行する順に返す。前提のツールを先にする
export function installCommands({ missing, all, tools, platform, skillText }) {
  const base = missing.filter((t) => t.base);
  if (base.length && !OS[platform]) stop('OS を見分けられない', `${missing.map((t) => t.name).join('、')} を自分でインストールしてから、もう一度実行する`);
  const out = base.map((t) => baseCommand(t.name, platform, skillText) ?? stop(`${t.name} の、${OS[platform]} のインストールのコマンドが、check-tools.mjs にない`, `${t.name} を自分でインストールしてから、もう一度実行する`));
  const own = missing.filter((t) => !t.base);
  if (own.length) {
    const withBrowser = all.some((t) => t.name === BROWSER);
    // 利用者のホームのフォルダの npm のキャッシュに書かないスキルは、キャッシュをツールのフォルダに置く
    const cache = withBrowser || all.some((t) => t.name === '@google/design.md') ? cacheOf(tools) : '';
    let command = `npm install --prefix "${tools}" ${own.map((t) => `${t.name}@${t.version}`).join(' ')}${cache}${withBrowser ? ' --save-exact' : ''}`;
    if (!withBrowser && own.some((t) => t.name === 'playwright')) command += ` && node "${tools}/node_modules/playwright/cli.js" install chromium`;
    out.push(command);
  }
  return [...new Set(out)];
}

// 質問の後ろに追加する文。ツールのフォルダの外に入る物と、管理者の権限を求めるコマンドと、承認する install script を、入れる前に知らせる
export function questionNotes({ missing, all, platform, skillText }) {
  const notes = [];
  const withBrowser = all.some((t) => t.name === BROWSER);
  if (withBrowser) notes.push(`npm が ${BROWSER} の install script(ブラウザの本体を取得する処理)を止めたときは、このパッケージの install script だけを承認して実行します。`);
  else if (missing.some((t) => t.name === 'playwright')) notes.push('ツールのフォルダの外の、playwright のブラウザのフォルダ(ms-playwright/)に、chromium の本体も取得します。');
  const admin = platform === 'win32' ? [...new Set(missing.filter((t) => t.base).map((t) => baseCommand(t.name, platform, skillText)).filter(Boolean))] : [];
  if (admin.length) notes.push(`${admin.map((c) => `\`${c}\``).join('、')} は、管理者の権限を求めます。`);
  return notes.join('');
}

// ツールのフォルダを作る。先に書く package.json は、前に入れたツールの行を残して重ねる(消すと、npm がそのツールを外すため)
function makeFolder(tools, seed) {
  try {
    fs.mkdirSync(tools, { recursive: true });
    fs.writeFileSync(path.join(tools, '.gitignore'), '*\n');
    if (!seed) return;
    const file = path.join(tools, 'package.json');
    const now = readJson(file) ?? {};
    const both = { ...now, ...seed };
    if (now.dependencies || seed.dependencies) both.dependencies = { ...now.dependencies, ...seed.dependencies };
    fs.writeFileSync(file, `${JSON.stringify(both, null, 2)}\n`);
  } catch (e) { stop(`ツールのフォルダを作れない(${e.message})`, `${tools} に書けるかを確かめてから、もう一度実行する`); }
}

// スキルの .tools/node_modules を、共有の置き場の node_modules へのリンクにする。前からある .tools/node_modules は、そのまま使う
function linkShared(tools, shared) {
  const modules = path.join(tools, 'node_modules');
  if (fs.lstatSync(modules, { throwIfNoEntry: false })) return;
  makeFolder(tools);
  try { fs.symlinkSync(`${shared}/node_modules`, modules, 'dir'); } catch (e) { stop(`${slash(modules)} を、共有の置き場 ${shared} へのリンクにできない(${e.message})`, `${tools} に書けるかを確かめてから、もう一度実行する`); }
}

function main([folder, mode, ...rest]) {
  if (!folder || rest.length || (mode && !['--prepare', '--installed', '--installed-again'].includes(mode))) stop('引数が、「"<SKILL.md があるフォルダ>" [--prepare | --installed | --installed-again]」の形でない', '引数を直してから、もう一度実行する');
  let skill, skillText;
  try { skill = fs.realpathSync(folder); skillText = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8'); } catch (e) { stop(`${folder} の SKILL.md を読めない(${e.message})`, 'スキルのフォルダに SKILL.md があるかを確かめてから、もう一度実行する'); }
  const all = readTools(skillText);
  if (!all.length) stop(`${slash(skill)}/SKILL.md の章「## 前提ツール」に、ツールの表がない`, 'スキルを入れ直してから、もう一度実行する');
  const tools = `${slash(skill)}/.tools`;
  const platform = process.platform;
  const shared = sharedTools();
  if (shared && all.some((t) => !t.base)) linkShared(tools, shared);
  const missing = all.filter((t) => !(t.base ? hasCommand(t.name, platform) : hasPackage(t, all, tools)));
  const names = missing.map((t) => t.name).join('、');
  if (shared && missing.length) stop(`${names} が、この PC のツールの共有の置き場 ${shared} にないか、版が違う`, `${tools}/node_modules が npm で入れたフォルダのときは、そのフォルダを消す。共有の置き場にないツールは、Nix の flake.nix に宣言して適用する。そのあとに、もう一度実行する`);
  if (mode === '--prepare') {
    const commands = installCommands({ missing, all, tools, platform, skillText });
    if (missing.some((t) => !t.base)) makeFolder(tools, readJson(path.join(skill, 'assets', 'tools.package.json')));
    commands.forEach((c, i) => console.log(`${i + 1}. ${c}`));
    return 0;
  }
  if (mode && missing.length) {
    if (mode === '--installed' && missing.some((t) => t.name === BROWSER)) {
      // npm の版によっては、依存の install script が、承認するまで動かず、ブラウザの本体が入らない
      const tail = `${BROWSER} --prefix "${tools}"${cacheOf(tools)}`;
      console.log(`1. npm install-scripts approve ${tail}\n   (終了コードが 0 でないときは、続けて、別名の npm approve-scripts ${tail} を実行する)\n2. npm rebuild ${tail}`);
      return 3;
    }
    console.error(`理由: ${names} をインストールできなかった。ユーザーが次にすること: 自分でインストールしてから、もう一度実行する`);
    return 1;
  }
  console.log(`ツールのフォルダ: ${tools}\n不足しているツール: ${names || 'なし'}\n質問に追加する文: ${(missing.length && questionNotes({ missing, all, platform, skillText })) || 'なし'}`);
  return missing.length ? 1 : 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    console.error(e instanceof Stop ? e.message : `理由: 前提ツールを確かめられない(${e.message})。ユーザーが次にすること: スキルを入れ直してから、もう一度実行する`);
    process.exitCode = 2;
  }
}
