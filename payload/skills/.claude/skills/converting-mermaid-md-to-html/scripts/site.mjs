#!/usr/bin/env node
// 目的: md を、Relearn のテーマの HTML の一式に変換して確かめる。動作の名前を 1 つ目の引数で受ける
// 引数: <動作: resolve / build / compare / place / check / sample> <動作ごとの引数>
// 読むもの: 動作ごとに、下の見出しの行に書く
// 書くもの: 動作ごとに、下の見出しの行に書く
// 終了コード: 0 は動作が済んだ。1 は check の外れあり。2 は引数の誤り。3 は place で 1 つも写さなかった。4 は上書きするファイルがある。5 から 11 と 127 は動作ごと(下の見出しの行)
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// ---- resolve: 目的: md ファイルのパスと出力先のフォルダを絶対パスに整え、md を読めるかを確かめ、題名を決める
// 引数: "<md ファイルのパス>" "<出力先のフォルダ>" [--title "<題名>"](題名を指定したときだけ付ける)
// 読むもの: <md ファイルのパス> の md
// 書くもの: なし(欄「md ファイルのパス」「出力先のフォルダ」「題名」を持つ JSON を標準出力に出す)
// 終了コード: 0 は決めた。2 は引数の誤り。5 は md を読めない。6 はホームのフォルダか現在のフォルダを得られない

export class StopError extends Error {
  constructor(code, reason, next) {
    super(reason);
    this.code = code;
    this.next = next;
  }
}

// 中止の表示に写す 2 行を標準エラーに出し、終了コードを返す。
export function reportStop(e) {
  if (!(e instanceof StopError)) throw e;
  console.error(止まる文(e.message, e.next));
  return e.code;
}

// build、compare、place の合否は 決まり/まとめ.sql/作ると写すの合否.sql が決める。止まるときは StopError を投げ、ほかは 出す物の 答え を返す
function judgeSite(material) {
  const all = [];
  JSON.stringify(material, (_, v) => { if (typeof v === 'string') all.push(v); return v; });
  const { send, back } = swapOddChars(all.join(''));
  const sent = JSON.parse(JSON.stringify(material, (_, v) => (typeof v === 'string' ? send(v) : v)));
  const got = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/作ると写すの合否.sql', import.meta.url)), inputs: { 件: { 中身: sent } } });
  const [p] = got.問題;
  if (p) throw new StopError(p.終了, back(p.理由), back(p.直し方));
  return got.出す物.答え;
}

// Windows の区切りも「/」にそろえ、どの OS でも、あとの step のコマンドとチャットの表示に同じ形で渡せるようにする。
export const toSlash = (p) => p.split(path.sep).join('/');

// チャットに出すパスは、作業フォルダ(現在のフォルダ)からの相対パスとする。
export const shownPath = (p) => toSlash(path.relative(process.cwd(), p));

// 先頭の「~」をホームのフォルダに置き換え、相対パスは現在のフォルダを基準にする。末尾の「/」は path.resolve が除く。
export function toAbsolute(p) {
  let full;
  try {
    // 「~」だけか、「~」の直後が区切りのときだけホームを指す(「~memo」のような名前は、そのまま扱う)。
    full = path.resolve(/^~(?=$|[\\/])/.test(p) ? path.join(os.homedir(), p.slice(1)) : p);
  } catch {
    throw new StopError(6, 'ホームのフォルダか現在のフォルダを得られない。', '絶対パスで指定してから、もう一度実行する。');
  }
  return toSlash(full);
}

// 先頭の frontmatter とコードブロックの外で、最初に「# 」で始まる行の「# 」より後ろを返す。なければ null を返す。
export function findTitle(md) {
  // 先頭の BOM と行末の CR は、行の文字として数えない。
  const lines = md.replace(/^\uFEFF/, '').split(/\r?\n/);
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  let fence = '';
  for (const line of lines.slice(end + 1)) {
    // コードブロックの開きと閉じは、字下げが 3 つまでの、3 つ以上続くバッククォートの行とする。閉じる行は、開いた行と同じか長い。
    const mark = line.match(/^ {0,3}(`{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1].length >= fence.length && mark[2].trim() === '') fence = '';
      continue;
    }
    // 開く行のバッククォートの後ろにバッククォートがある行は、1 行の中のコードなので、開きに数えない。
    if (mark && !mark[2].includes('`')) {
      fence = mark[1];
      continue;
    }
    if (line.startsWith('# ')) return line.slice(2);
  }
  return null;
}

export function resolveInput(mdPath, outDir, title) {
  const md = toAbsolute(mdPath);
  const out = toAbsolute(outDir);
  let text;
  try {
    text = fs.readFileSync(md, 'utf8');
  } catch {
    throw new StopError(5, `${md} を読めない。`, 'パスを直してから、もう一度実行する。');
  }
  // ファイル名から除くのは、末尾の「.md」だけとする。
  return { 'md ファイルのパス': md, '出力先のフォルダ': out, 題名: title ?? findTitle(text) ?? path.basename(md).replace(/\.md$/, '') };
}

const resolveMain = {
  形: 'resolve "<md ファイルのパス>" "<出力先のフォルダ>" [--title "<題名>"]',
  合う: ([md, out, flag, title], n) => md && out && (n === 2 || (n === 4 && flag === '--title' && title)),
  動く: ([md, out, , title]) => { console.log(JSON.stringify(resolveInput(md, out, title), null, 2)); return 0; },
};

// ---- build: 目的: 変換の下書きのフォルダを新しく作り、Relearn のテーマの取得、設定ファイル 6 本の書き出し、md のコピー、hugo の実行を順に行って、出力先のフォルダに置く前の一式を作る
// 引数: "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<題名>" "<ツールのフォルダのパス>"
// 読むもの: <md ファイルのパス> の md、assets/ の hugo.toml と theme-sekkei.css と start.html と custom-header.html、<ツールのフォルダのパス>/node_modules/hugo-extended/ の dist/cli.mjs と bin/ の hugo、git clone で取得した Relearn 9.1.0
// 書くもの: <変換の下書きのフォルダ> の下の content/、themes/、assets/、layouts/、hugo.toml、public/、.hugo_build.lock。環境変数 TMPDIR の下の一時フォルダ(Relearn の取得先。終わる前に消す)
// 終了コード: 0 は HTML を作った。2 は引数の誤り。5 は変換の下書きのフォルダがすでにある。6 は変換の下書きのフォルダか取得先を作れない。7 は Relearn の取得か展開の失敗。8 は設定ファイルを書けない。9 は md のコピーの失敗。10 は hugo の失敗。11 は public/index.html がない。127 は hugo-extended のファイルがない(何も書かずに終わる)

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
  judgeSite({ 種: '出力先', 道: out, ある: fs.existsSync(out) });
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

const hugoHome = (tools) => path.join(tools, 'node_modules', 'hugo-extended');

// hugo-extended のファイルがないときは、「ない物: 」の行を出して 127 で終わる(入れてよいかは、SKILL.md の step 1-3 が聞く)。入れたあとに同じコマンドを実行し直せるように、変換の下書きのフォルダを作る前に確かめる。
// dist/cli.mjs は、本体がないと自分で取得しようとするので、本体の有無も確かめる。
function requireHugo(tools) {
  const home = hugoHome(tools);
  for (const f of [path.join(home, 'bin', process.platform === 'win32' ? 'hugo.exe' : 'hugo'), path.join(home, 'dist', 'cli.mjs')]) if (!fs.existsSync(f)) throw new StopError(127, `ない物: hugo-extended(${f} がない)`, 'AI が、step 1-3 で入れてよいかを 1 回だけ聞き、step 1-4 で入れてから、この step を続ける');
}

function runHugo(out, tools) {
  const home = hugoHome(tools);
  const cannotRun = (why) => new StopError(10, `HTML の生成が失敗した。hugo を実行できない(${why})。`, `${tools} を消してから、もう一度実行する。`);
  const r = spawnSync(process.execPath, [path.join(home, 'dist', 'cli.mjs'), '--source', out, '--cleanDestinationDir'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw cannotRun(r.error.message);
  // hugo は、Windows では CRLF で行を区切るので、2 つの改行の形で分ける。
  const lines = `${r.stdout}\n${r.stderr}`.split(/\r?\n/).map((l) => l.trim());
  // dist/cli.mjs は、本体を起動できないときに、「Failed to」で始まる行を出して終了コード 1 で終わる。md の誤りと分ける。
  const launch = lines.find((l) => /^Failed to (spawn|initialize) Hugo/.test(l));
  if (launch) throw cannotRun(launch);
  // 警告の行(WARN)は毎回出るので、失敗の理由には、ERROR の語を持つ行だけを使う。
  const errors = lines.filter((l) => /\bERROR\b/.test(l));
  judgeSite({ 種: 'hugo', 状態: r.status, 誤り行: errors, HTMLがある: fs.existsSync(path.join(out, 'public', 'index.html')) });
}

const buildMain = {
  形: 'build "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<題名>" "<ツールのフォルダのパス>"',
  // 題名は、md の最初の H1 が「# 」だけのときに空になるので、空かどうかを確かめない。
  合う: ([md, out, , tools], n) => n === 4 && md && out && tools,
  動く: ([md, out, title, tools]) => {
    requireHugo(tools);
    createFolders(out);
    fetchTheme(out);
    writeSettings(out, title);
    copyMarkdown(md, out);
    runHugo(out, tools);
    return 0;
  },
};

// ---- compare: 目的: 変換の下書きを出力先のフォルダの今の中身と比べ、設定ファイル 6 本と Hugo のビルドのロックのうち書くファイルの一覧、上書きするファイルの一覧、最終出力の表の「ファイル」の行のうち中身が同じファイルの一覧を出す
// 引数: "<変換の下書きのフォルダ>" "<出力先のフォルダ>"
// 読むもの: <変換の下書きのフォルダ> と <出力先のフォルダ> の下のすべてのファイル
// 書くもの: なし(欄「書く一覧」「上書きするファイル」「変更なし」を持つ JSON を標準出力に出す)
// 終了コード: 0 は上書きするファイルがない。2 は引数の誤り。4 は上書きするファイルがある。5 は出力先のフォルダに変換の下書きにないものがあるか、出力先がフォルダでない。6 は変換の下書きか出力先を読めない

// ユーザーへの完了の報告に、パスを 1 つずつ出すファイル(SKILL.md の最終出力の表の、出力の種類が「ファイル」の行)。
const REPORTED = [...SETTINGS.map(([rel]) => rel), 'content/_index.md', '.hugo_build.lock', 'public/index.html'];

// 変換の下書きのファイルのうち、ファイルを書くツールで書くもの。ロックは、hugo が作ったときだけ含む。
export const writtenByTool = (draft) => [...SETTINGS.map(([rel]) => rel), '.hugo_build.lock'].filter((rel) => fs.existsSync(path.join(draft, rel)));

// フォルダの下のすべてのファイルとフォルダを、「/」区切りの相対パスで返す。
export function listEntries(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => ({ rel: toSlash(path.relative(dir, path.join(e.parentPath ?? e.path, e.name))), folder: e.isDirectory() }));
}

export const sameFile = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));

// NUL と片方だけのサロゲートは SQL を通すと別の字になるので、文にない私用領域の字に替えて渡し、戻った文で元に戻す。
function swapOddChars(all) {
  const { 替える, 戻す } = 字を替える(all);
  return { send: 替える, back: 戻す };
}

// 決まり/まとめ.sql/変換のフォルダの確かめ.sql を動かし、最初の外れ(終了、理由、直し方)を返す。外れがないときは undefined
const judgeFolder = (values, lists) => judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/変換のフォルダの確かめ.sql', import.meta.url)), inputs: { ...Object.fromEntries(Object.entries(values).map(([k, 値]) => [k, { 値 }])), ...Object.fromEntries(Object.entries(lists).map(([k, 中身]) => [k, { 中身 }])) } }).問題[0];

export function compareSite(draft, out) {
  try {
    const made = listEntries(draft);
    const exists = fs.existsSync(out);
    const notFolder = exists && !fs.statSync(out).isDirectory();
    const entries = exists && !notFolder ? listEntries(out) : [];
    const { send, back } = swapOddChars([out, ...[...made, ...entries].map((e) => e.rel)].join('/'));
    const sent = (list) => list.map((e) => ({ rel: send(e.rel), folder: e.folder }));
    // 止まるかは 決まり/まとめ.sql/変換のフォルダの確かめ.sql が決める。
    const wrong = judgeFolder({ 出力先: send(out), フォルダでない: notFolder ? '1' : '0' }, { 下書きの中: sent(made), 出力先の中: sent(entries) });
    if (wrong) throw new StopError(wrong.終了, back(wrong.理由), back(wrong.直し方));
    const now = new Map(entries.map((e) => [e.rel, e.folder]));
    const files = made.filter((e) => !e.folder).map((e) => e.rel);
    const same = files.filter((rel) => now.has(rel) && sameFile(path.join(draft, rel), path.join(out, rel)));
    const at = (dir, rel) => `${dir}/${rel}`;
    const shown = (rel) => shownPath(path.join(out, rel));
    return {
      書く一覧: writtenByTool(draft).filter((rel) => !same.includes(rel)).map((rel) => ({ 書く先: at(out, rel), 一時フォルダの中のパス: at(draft, rel), 既にあるか: now.has(rel), 空のファイルか: fs.statSync(path.join(draft, rel)).size === 0 })),
      上書きするファイル: files.filter((rel) => now.has(rel) && !same.includes(rel)).map(shown),
      変更なし: REPORTED.filter((rel) => same.includes(rel)).map(shown),
    };
  } catch (e) {
    if (e instanceof StopError) throw e;
    throw new StopError(6, `変換の下書きか出力先のフォルダを読めない。${e.message}。`, `${out} の権限を確かめてから、もう一度実行する。`);
  }
}

const compareMain = {
  形: 'compare "<変換の下書きのフォルダ>" "<出力先のフォルダ>"',
  合う: (a, n) => n === 2 && !a.includes(''),
  動く: (argv) => {
    const result = compareSite(...argv);
    console.log(JSON.stringify(result, null, 2));
    return judgeSite({ 種: '比べ', 数: result.上書きするファイル.length }).終了;
  },
};

// ---- place: 目的: 変換の下書きのうち、設定ファイル 6 本と Hugo のビルドのロックのほかのすべてを、中身が同じファイルを飛ばして出力先のフォルダに写す。中身が違うファイルが既にあれば、--yes があるときだけ上書きする
// 引数: "<変換の下書きのフォルダ>" "<出力先のフォルダ>" [--yes](上書きしてよいときだけ付ける)
// 読むもの: <変換の下書きのフォルダ> の下のすべてのファイルと、<出力先のフォルダ> の下の同じパスのファイル
// 書くもの: <出力先のフォルダ> の下の content/、themes/、public/ と、assets/ と layouts/ のフォルダ(終了コード 4 のときは、どこにも書かず、上書きするパスの一覧を標準出力に出す)
// 終了コード: 0 は写した。2 は引数の誤り。3 は写すファイルがすべて同じ中身で、1 つも写さなかった。4 は --yes がなく、上書きするファイルがある。5 は書けない

// 写したファイルの数と、上書きの許可がないために止めたパスの一覧を返す。一覧が空でないときは、何も書いていない。
export function placeSite(draft, out, overwrite) {
  try {
    // ファイルを書くツールで書くものは写さない。書き損じは、あとの確かめが見つける。
    const written = writtenByTool(draft);
    const entries = listEntries(draft).filter((e) => !written.includes(e.rel));
    const differ = entries.filter((e) => !e.folder && fs.existsSync(path.join(out, e.rel)) && !sameFile(path.join(draft, e.rel), path.join(out, e.rel))).map((e) => e.rel);
    if (judgeSite({ 種: '上書き', 数: differ.length, 許可: Boolean(overwrite) }).止める) return { copied: 0, blocked: differ.map((rel) => shownPath(path.join(out, rel))) };
    let copied = 0;
    for (const { rel, folder } of entries) {
      const [from, to] = [path.join(draft, rel), path.join(out, rel)];
      if (folder) fs.mkdirSync(to, { recursive: true });
      else if (!fs.existsSync(to) || differ.includes(rel)) {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        copied += 1;
      }
    }
    return { copied, blocked: [] };
  } catch (e) {
    throw new StopError(5, `${out} に変換のフォルダの中身を書けない。${e.message}。`, `${out} の権限を確かめてから、もう一度実行する。`);
  }
}

const placeMain = {
  形: 'place "<変換の下書きのフォルダ>" "<出力先のフォルダ>" [--yes]',
  合う: ([draft, out, flag], n) => draft && out && n <= 3 && (n < 3 || flag === '--yes'),
  動く: ([draft, out, flag]) => {
    const { copied, blocked } = placeSite(draft, out, flag === '--yes');
    for (const p of blocked) console.log(p);
    return judgeSite({ 種: '終了', 止めた: blocked.length, 写した: copied }).終了;
  },
};

// ---- check: 目的: 出力先のフォルダが、変換の下書きと 1 字も違わない一式、md と 1 字も違わない md のコピー、除くファイルを持たない Relearn のテーマ、空でない HTML を持つかを確かめ、md のコピーのリンク先と禁止語の外れを数える
// 引数: "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<出力先のフォルダ>"
// 読むもの: <md ファイルのパス> の md、<変換の下書きのフォルダ> と <出力先のフォルダ> の下のすべてのファイル、環境変数 TEXTLINT_JS の textlint と、環境変数 TEXTLINT_DIR の .textlintrc.json と、禁止語の辞書の ai-words-dict.json か banned-words.sql(あるときだけ)
// 書くもの: なし(欄「確かめたファイル」「ファイルがないリンク先」「禁止語」を持つ JSON を標準出力に、外れと、飛ばした検査を標準エラーに出す)
// 終了コード: 0 は外れなし(md のコピーのリンク先と禁止語の外れは、終了コードを変えない)。1 は外れあり。2 は引数の誤り。5 は変換の下書きか出力先のフォルダを読めない

// 変換のフォルダの外れを 1 行にまとめた、理由と直し方を返す(合否は 決まり/まとめ.sql/変換のフォルダの確かめ.sql が決める)。外れがないときは undefined
function checkSite(md, draft, out) {
  const made = listEntries(draft).filter((e) => !e.folder).map((e) => e.rel);
  // 下書きを開けないときの誤りの文を集める。止まるかは 決まり/まとめ.sql/変換のフォルダの確かめ.sql が決める
  const shut = made.flatMap((rel) => { try { fs.closeSync(fs.openSync(path.join(draft, rel))); return []; } catch (e) { return [e.message]; } });
  const { send, back } = swapOddChars(shut[0] ?? '');
  const values = { md, 下書き: draft, 出力先: out, 先: path.dirname(path.join(out, 'x')), テーマ: THEME_DIR };
  const wrong = judgeFolder({ ...values, ...(shut.length ? { 開けない: send(shut[0]) } : {}) }, { 作った物: made });
  return wrong && { ...wrong, 理由: back(wrong.理由) };
}

// リンク先の「#」以降を除き、空と、「<英字>:」か「/」で始まるものを除いた、相対パスのリンク先のうち、ファイルがないものを返す(決まりは 決まり/まとめ.sql/切れたリンク.sql)。
export function brokenLinks(file) {
  // 角括弧の文字列に、空白を含まない丸括弧のリンク先を続けた形を全件拾う。
  const links = [...fs.readFileSync(file, 'utf8').matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => {
    const 先 = m[1].split('#')[0];
    let name = 先;
    try {
      name = decodeURIComponent(先);
    } catch {
      // URL のエンコードの形でない「%」を持つリンク先は、書かれたままの名前で確かめる。
    }
    return { 先, 道: path.resolve(path.dirname(file), name) };
  });
  return judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/切れたリンク.sql', import.meta.url)), inputs: { リンク: { 中身: links } } }).出す物.切れた;
}

// 禁止語の辞書の語の件数を返す。確かめられないときは、件数の代わりに、理由(why)と、次に確かめられるようにする方法(next)を返す。
export function countBannedWords(file) {
  const { TEXTLINT_JS: bin, TEXTLINT_DIR: dir } = process.env;
  if (!bin || !dir || ![bin, path.join(dir, '.textlintrc.json')].every((f) => fs.existsSync(f)) || !['banned-words.sql', 'ai-words-dict.json'].some((f) => fs.existsSync(path.join(dir, f)))) return { why: '辞書か textlint がない', next: '環境変数 TEXTLINT_JS に textlint の JS のパスを、TEXTLINT_DIR に .textlintrc.json と、ai-words-dict.json か banned-words.sql があるフォルダを入れる。' };
  // 辞書が banned-words.sql のフォルダでは、検査の規則も同じフォルダの .js にあり、--rulesdir で渡さないと、1 件も調べずに終わる。
  const rules = fs.readdirSync(dir).includes('banned-words.sql') ? ['--rulesdir', dir] : [];
  const r = spawnSync(process.execPath, [bin, '--config', path.join(dir, '.textlintrc.json'), ...rules, '--format', 'json', file], { cwd: dir, encoding: 'utf8' });
  try {
    return { count: JSON.parse(r.stdout).reduce((n, f) => n + f.messages.length, 0) };
  } catch {
    return { why: 'textlint が結果を返さなかった', next: `${bin} を ${dir} で実行できるかを確かめる。${r.stderr ?? ''}`.trim() };
  }
}

const checkMain = {
  形: 'check "<md ファイルのパス>" "<変換の下書きのフォルダ>" "<出力先のフォルダ>"',
  合う: (a, n) => n === 3 && !a.includes(''),
  動く: (argv) => {
    let wrong;
    try {
      wrong = checkSite(...argv);
    } catch (e) {
      throw new StopError(5, `変換の下書きか出力先のフォルダを読めない。${e.message}。`, `${argv[2]} の権限を確かめてから、もう一度実行する。`);
    }
    if (wrong) throw new StopError(wrong.終了, wrong.理由, wrong.直し方);
    const copy = path.join(argv[2], 'content', '_index.md');
    const links = brokenLinks(copy);
    const words = countBannedWords(copy);
    if (words.why) console.error(`検査を飛ばした: 禁止語(${words.why})。${words.next}`);
    console.log(JSON.stringify({
      確かめたファイル: shownPath(copy),
      ファイルがないリンク先: `${links.length} 件${links.length > 0 ? `(${links.join('、')})` : ''}`,
      禁止語: words.why ? `確かめていない(${words.why})` : `${words.count} 件`,
    }, null, 2));
    return 0;
  },
};

// ---- sample: 目的: 架空の md(サンプル商店の注文の流れ)から、変換のフォルダのうち、設定ファイル 6 本と md のコピーを見本として作る。Relearn の取得と hugo の実行は行わない
// 引数: "<見本のフォルダ>"
// 読むもの: assets/ の hugo.toml と theme-sekkei.css と start.html と custom-header.html、<見本のフォルダ>/注文の流れ.md(先に書く)
// 書くもの: <見本のフォルダ>/注文の流れ.md と、<見本のフォルダ>/注文の流れ-html/ の下の設定ファイル 6 本と content/_index.md
// 終了コード: 0 は書いた。2 は引数の誤り。5 は <見本のフォルダ>/注文の流れ-html がすでにある。6 はフォルダか見本の md を書けない。8 は設定ファイルを書けない。9 は md のコピーの失敗

export const SAMPLE_MD = `# 注文の流れ

サンプル商店が、注文を受けてから品物を送るまでの流れです。

\`\`\`mermaid
flowchart LR
  A[注文を受ける] --> B{在庫があるか}
  B -->|ある| C[品物を送る]
  B -->|ない| D[取り寄せる]
  D --> C
\`\`\`
`;

export function makeSample(dir) {
  const md = path.join(dir, '注文の流れ.md');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(md, SAMPLE_MD);
  } catch (e) {
    throw new StopError(6, `見本の md を書けない。${e.message}。`, `${dir} に書けるかを確かめてから、もう一度実行する。`);
  }
  const input = resolveInput(md, path.join(dir, '注文の流れ-html'));
  createFolders(input['出力先のフォルダ']);
  writeSettings(input['出力先のフォルダ'], input.題名);
  copyMarkdown(input['md ファイルのパス'], input['出力先のフォルダ']);
}

const sampleMain = {
  形: 'sample "<見本のフォルダ>"',
  合う: ([dir], n) => n === 1 && dir !== '',
  動く: ([dir]) => { makeSample(dir); return 0; },
};

const ACTIONS = { resolve: resolveMain, build: buildMain, compare: compareMain, place: placeMain, check: checkMain, sample: sampleMain };
if (直接か(import.meta.url)) {
  const [action, ...args] = process.argv.slice(2);
  try {
    if (!Object.hasOwn(ACTIONS, action ?? '')) throw new StopError(2, '動作の名前がないか違う。', 'node scripts/site.mjs <resolve / build / compare / place / check / sample> <動作ごとの引数> の形にしてから、もう一度実行する。');
    const { 形, 合う, 動く } = ACTIONS[action];
    if (!合う(args, args.length)) throw new StopError(2, '引数の数か形が違う。', `node scripts/site.mjs ${形} の形にしてから、もう一度実行する。`);
    process.exitCode = 動く(args);
  } catch (e) {
    process.exitCode = reportStop(e);
  }
}
