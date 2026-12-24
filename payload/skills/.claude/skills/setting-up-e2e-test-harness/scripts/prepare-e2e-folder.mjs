#!/usr/bin/env node
// 目的: アプリのリポジトリに e2e/work/.e2e/ を作り、git の除外のファイルにない行だけを末尾に追加する。--only のときは、書く先を 1 つに絞って書く。--compare のときは、何も書かずに、書く先ごとに今の中身と比べた結果だけを出す
// 引数: [--compare か --only <work か exclude>] "<アプリのリポジトリのパス>"(--only work は e2e/work/.e2e/ だけ、--only exclude は git の除外のファイルだけを書く)
// 読むもの: git の除外のファイル(git rev-parse --git-path info/exclude が指すファイル)、git のルートからアプリのリポジトリまでのパス(git rev-parse --show-prefix)
// 書くもの: e2e/work/.e2e/、git の除外のファイルに追加する行(アプリのリポジトリが git のルートの下のフォルダのときは、git のルートからのパスを前に付けた行)(--compare のときは書かず、書く先ごとに「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 1 行を標準出力に出す)
// 終了コード: 0 は書けた。2 は呼び出しの誤りか、git のコマンドかファイルの書き込みが失敗した
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// e2e/ の秘密の値と、作業のファイルと、入れた部品を git に載せず、e2e/node_modules は末尾に / を付けずに環境の node_modules へのリンクも除くため
const E2E_LINES = ['e2e/secrets/', 'e2e/work/', 'e2e/node_modules', 'e2e/.npm-cache/', 'e2e/.config/'];
// --compare は、書く前に比べる step が、書かずに比べた結果だけを得るため
const compare = process.argv[2] === '--compare';
// --only は、書く step が、書く先ごとに 1 件ずつ回して、中身が同じ書く先を飛ばすため
const ONLY = ['work', 'exclude'];
const onlyGiven = process.argv[2] === '--only';
const only = onlyGiven ? process.argv[3] : null;
const [appPath, ...extra] = process.argv.slice(compare ? 3 : onlyGiven ? 4 : 2);
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
if (!appPath || extra.length > 0) stop('引数が足りないか多い', 'node prepare-e2e-folder.mjs [--compare か --only <work か exclude>] "<アプリのリポジトリのパス>" の形で実行し直す');
if (onlyGiven && !ONLY.includes(only)) stop(`--only の値「${only ?? ''}」が ${ONLY.join('、')} のどれでもない`, `--only のあとに ${ONLY.join('か')} を渡して実行し直す`);
const doing = (k) => only === null || only === k;
const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' });
if (git.status !== 0) stop(`git の除外のファイルのパスを決められない(${git.stderr.trim()})`, 'アプリのリポジトリのパスが git のリポジトリのフォルダを指すかを確かめ、直して実行し直す');
const excludePath = path.resolve(appPath, git.stdout.trim());
// git の除外のファイルの行は、git のルートからのパスとして読まれるので、アプリのリポジトリが git のルートの下のフォルダのときは、ルートからのパス(git のルートのときは空)を行の前に付けるため
const prefix = spawnSync('git', ['-C', appPath, 'rev-parse', '--show-prefix'], { encoding: 'utf8' });
if (prefix.status !== 0) stop(`git のルートからのパスを決められない(${prefix.stderr.trim()})`, 'アプリのリポジトリのパスが git の作業ツリーの中のフォルダを指すかを確かめ、直して実行し直す');
// 1 つ目の正規表現は、git の出力の末尾の改行だけを除く。2 つ目はフォルダの名前の *、?、[、\ に、3 つ目は先頭の # と ! に、\ を付けて、git に記号でなく字のまま読ませる
const linePrefix = prefix.stdout.replace(/\r?\n$/, '').replace(/[\\*?[]/g, '\\$&').replace(/^[#!]/, '\\$&');
const LINES = E2E_LINES.map((l) => `${linePrefix}${l}`);
// 行の末尾の空白は git が読まないので除き、先頭の空白は git がフォルダの名前の字として読むので残して、今ある行と比べるため
const linesOf = (text) => new Set(text.split('\n').map((s) => s.trimEnd()));
if (compare) {
  try {
    const work = path.join(appPath, 'e2e', 'work', '.e2e');
    console.log(`${fs.existsSync(work) ? '同じ' : 'ない'}: ${work}`);
    const now = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : null;
    const have = linesOf(now ?? '');
    const add = LINES.filter((l) => !have.has(l));
    console.log(`${now === null ? 'ない' : add.length === 0 ? '同じ' : '違う'}: ${excludePath}`);
    for (const l of add) console.log(`追加する行: ${l}`);
  } catch (e) {
    stop(`読めない(${e.message})`, 'アプリのリポジトリの .git/info と e2e/ の読み取りの権限を確かめ、直して実行し直す');
  }
  process.exit(0);
}
try {
  if (doing('work')) {
    const work = path.join(appPath, 'e2e', 'work', '.e2e');
    fs.mkdirSync(work, { recursive: true });
    console.log(`作業のフォルダ: ${work}`);
  }
  if (doing('exclude')) {
    fs.mkdirSync(path.dirname(excludePath), { recursive: true });
    const now = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : '';
    const have = linesOf(now);
    const add = LINES.filter((l) => !have.has(l));
    if (add.length > 0) fs.appendFileSync(excludePath, (now === '' || now.endsWith('\n') ? '' : '\n') + add.join('\n') + '\n');
    console.log(`git の除外のファイル: ${excludePath}`);
    for (const l of add) console.log(`追加した行: ${l}`);
    console.log(`追加した行の数: ${add.length}`);
  }
} catch (e) {
  stop(`書けない(${e.message})`, 'アプリのリポジトリの .git/info と e2e/work/.e2e/ の書き込みの権限を確かめ、直して実行し直す');
}
