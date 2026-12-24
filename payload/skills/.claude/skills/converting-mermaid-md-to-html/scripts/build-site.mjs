#!/usr/bin/env node
// 目的: 変換の下書きのフォルダを新しく作り、Relearn のテーマの取得、設定ファイル 6 本の書き出し、md のコピー、hugo の実行を順に行って、出力先のフォルダに置く前の一式を作る
// 引数: "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<題名>" "<ツールのフォルダのパス>"
// 読むもの: <md ファイルのパス> の md、assets/ の hugo.toml と theme-sekkei.css と start.html と custom-header.html、<ツールのフォルダのパス>/node_modules/hugo-extended/ の dist/cli.mjs と bin/ の hugo、git clone で取得した Relearn 9.1.0
// 書くもの: <変換の下書きのフォルダ> の下の content/、themes/、assets/、layouts/、hugo.toml、public/、.hugo_build.lock。環境変数 TMPDIR の下の一時フォルダ(Relearn の取得先。終わる前に消す)
// 終了コード: 0 は HTML を作った。2 は引数の誤り。5 は変換の下書きのフォルダがすでにある。6 は変換の下書きのフォルダか取得先を作れない。7 は Relearn の取得か展開の失敗。8 は設定ファイルを書けない。9 は md のコピーの失敗。10 は hugo の失敗。11 は public/index.html がない
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StopError, reportStop } from './resolve-input.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const THEME_URL = 'https://github.com/McShelby/hugo-theme-relearn.git';
const THEME_VERSION = '9.1.0';
// 取得が長引いたときに、呼び出した側の時間切れより先に自分で止まり、取得先を消して中止の理由を出せるようにする。
const FETCH_LIMIT_MS = 100 * 1000;
const FOLDERS = ['content', 'themes', 'assets/css', 'layouts/partials/topbar/area'];
export const THEME_DIR = 'themes/hugo-theme-relearn';

// 変換のフォルダが持つ設定ファイル。型が null のファイルは、中身のない 0 バイトのファイルとして書き、テーマの同じ名前の部品を消す。
// hugo.toml の languageCode は、非推奨の警告が出るが、出力を変えないためにこの形のまま書く。
export const SETTINGS = [
  ['hugo.toml', 'hugo.toml'],
  ['assets/css/theme-sekkei.css', 'theme-sekkei.css'],
  ['layouts/partials/menu-footer.html', null],
  ['layouts/partials/heading.html', null],
  ['layouts/partials/topbar/area/start.html', 'start.html'],
  ['layouts/partials/custom-header.html', 'custom-header.html'],
];

// 設定ファイル 1 本の中身を返す。
export function settingText(template, title) {
  if (template === null) return '';
  const text = fs.readFileSync(path.join(ASSETS, template), 'utf8');
  // 題名は、TOML の二重引用符の文字列の中で特別な意味を持つ「\」と「"」の前に「\」を付ける。
  const escaped = title.replace(/[\\"]/g, '\\$&');
  // 題名の中の「$&」などが置き換えの記号として読まれないように、関数で渡す。
  return template === 'hugo.toml' ? text.replace('<題名>', () => escaped) : text;
}

export function createFolders(out) {
  if (fs.existsSync(out)) throw new StopError(5, `${out} がすでにある。`, '別のフォルダを指定してから、もう一度実行する。');
  try {
    for (const f of FOLDERS) fs.mkdirSync(path.join(out, f), { recursive: true });
  } catch (e) {
    throw new StopError(6, `${out} を作れなかった。${e.message}。`, 'フォルダの権限を確かめてから、もう一度実行する。');
  }
}

// Relearn の配布物のうち、Git の管理のフォルダと、AI の実行環境が読むフォルダとファイルを除いて写す。シンボリックリンクは、取得先を消したあとも読めるように、指す先の中身を写す。
export function copyTheme(from, to) {
  const skip = (rel) => rel === '.git' || rel === '.claude' || path.basename(rel) === 'CLAUDE.md';
  fs.cpSync(from, to, { recursive: true, dereference: true, filter: (src) => !skip(path.relative(from, src)) });
}

function fetchTheme(out) {
  let tmp;
  try {
    tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'converting-mermaid-md-to-html-'));
  } catch {
    throw new StopError(6, '一時フォルダに取得先を作れない。', '一時フォルダの権限を確かめてから、もう一度実行する。');
  }
  const failed = () => new StopError(7, 'Relearn の取得か展開が失敗した。', 'github.com に接続できるかを確かめてから、もう一度実行する。');
  try {
    const r = spawnSync('git', ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', THEME_VERSION, THEME_URL, tmp], { encoding: 'utf8', timeout: FETCH_LIMIT_MS });
    if (r.status !== 0) {
      process.stderr.write(r.stderr || `${r.error?.message ?? 'git が途中で止まった'}\n`);
      throw failed();
    }
    try {
      copyTheme(tmp, path.join(out, THEME_DIR));
    } catch (e) {
      console.error(e.message);
      throw failed();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function writeSettings(out, title) {
  const bad = [];
  for (const [rel, template] of SETTINGS) {
    try {
      fs.writeFileSync(path.join(out, rel), settingText(template, title));
    } catch {
      bad.push(path.join(out, rel));
    }
  }
  if (bad.length > 0) throw new StopError(8, `${bad.join('、')} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
}

export function copyMarkdown(md, out) {
  try {
    fs.copyFileSync(md, path.join(out, 'content', '_index.md'));
  } catch (e) {
    throw new StopError(9, `md のコピーが失敗した。${e.message}。`, `${md} を読めるかと、一時フォルダに書けるかを確かめてから、もう一度実行する。`);
  }
}

function runHugo(out, tools) {
  const home = path.join(tools, 'node_modules', 'hugo-extended');
  const cannotRun = (why) => new StopError(10, `HTML の生成が失敗した。hugo を実行できない(${why})。`, `${tools} を消してから、もう一度実行する。`);
  // dist/cli.mjs は、本体がないと自分で取得しようとするので、先に本体の有無を確かめる。
  for (const f of [path.join(home, 'bin', process.platform === 'win32' ? 'hugo.exe' : 'hugo'), path.join(home, 'dist', 'cli.mjs')]) if (!fs.existsSync(f)) throw cannotRun(`${f} がない`);
  const r = spawnSync(process.execPath, [path.join(home, 'dist', 'cli.mjs'), '--source', out, '--cleanDestinationDir'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw cannotRun(r.error.message);
  // hugo は、Windows では CRLF で行を区切るので、2 つの改行の形で分ける。
  const lines = `${r.stdout}\n${r.stderr}`.split(/\r?\n/).map((l) => l.trim());
  // dist/cli.mjs は、本体を起動できないときに、「Failed to」で始まる行を出して終了コード 1 で終わる。md の誤りと分ける。
  const launch = lines.find((l) => /^Failed to (spawn|initialize) Hugo/.test(l));
  if (launch) throw cannotRun(launch);
  // 警告の行(WARN)は毎回出るので、失敗の理由には、ERROR の語を持つ行だけを使う。
  const errors = lines.filter((l) => /\bERROR\b/.test(l));
  const stop = (code, fallback) => new StopError(code, `HTML の生成が失敗した。${errors.join('、') || fallback}。`, 'md 側を直してから、もう一度実行する。');
  if (r.status !== 0) throw stop(10, 'hugo の終了コードが 0 でなかった');
  if (!fs.existsSync(path.join(out, 'public', 'index.html'))) throw stop(11, 'public/index.html が作られなかった');
}

function main(argv) {
  try {
    const [md, out, title, tools] = argv;
    // 題名は、md の最初の H1 が「# 」だけのときに空になるので、空かどうかを確かめない。
    if (argv.length !== 4 || !md || !out || !tools) throw new StopError(2, '引数の数か形が違う。', 'node scripts/build-site.mjs "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<題名>" "<ツールのフォルダのパス>" の形にしてから、もう一度実行する。');
    createFolders(out);
    fetchTheme(out);
    writeSettings(out, title);
    copyMarkdown(md, out);
    runHugo(out, tools);
    return 0;
  } catch (e) {
    return reportStop(e);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
