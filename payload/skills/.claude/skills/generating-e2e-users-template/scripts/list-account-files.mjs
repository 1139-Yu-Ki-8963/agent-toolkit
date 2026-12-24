#!/usr/bin/env node
// 目的: アプリのリポジトリの全階層から、パスか中身に seed、fixture、user、account、role と、日本語の語(アカウント、ユーザー、利用者、ログイン、パスワード、権限、ロール)を持つファイルを、除くフォルダとファイルを除いて列挙し、アカウントの行らしさで点数を付け、読む件数と大きさの上限の中で読むファイルを選ぶ。除くものは、出力先のフォルダ、.git、.tools、依存の部品、ビルドと生成の結果、secrets/、名前が .env で始まるファイル、鍵のファイル、型定義、圧縮したコード(.min.js)、依存の固定のファイル、パスに語を持たない 2 MB を超えるファイルとする。上限を超えるときは、点数が 3 以上のファイルを点数の高い順に見て、上限に収まるファイルを選び、選ばなかったファイルを理由と一緒に残す。
// 引数: "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] [--out "<一時フォルダのパス>"](出力先のフォルダは、列挙から除く。--out があるときは、全文の JSON を一時フォルダに書き、標準出力に要約を出す)
// 読むもの: <アプリのリポジトリのパス> の下の、読む形式(SQL、JSON、YAML、TypeScript か JavaScript のコード、Markdown)のファイルの名前と中身(中身は出さず、点数を付ける形だけを見る)。形のファイル references/読むファイルの一覧.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: --out がないときは、なし(標準出力に {"files":[<読むファイルの相対パス>...]} を出す)。--out があるときは、<一時フォルダのパス>/読むファイルの一覧.json(files と、選ばなかったファイルの点数と大きさと理由の notSelected)と、標準出力の要約({"files","count","bytes","notSelectedByFolder","limits","fullList"})
// 終了コード: 0 は読むファイルを 1 件以上選んだ。1 は 0 件(標準エラーに理由とユーザーが次にすることを出す)。2 は呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない。アプリのリポジトリの中に、読む権限のないフォルダかファイルがあるときと、一時フォルダに JSON を書けないか、書いた JSON が形に合わないか、形を確かめられないときも 2
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeShaped, stopOnShapeError } from './shape-guard.mjs';

// 除くフォルダ。依存の部品、git の記録、パスワードを持つ secrets の中、スキルごとのツールの置き場は読まない
// ビルドの結果、カバレッジの結果、生成したコードのフォルダも、アカウントを書く元のファイルでないので読まない
const SKIP_DIRS = new Set(['node_modules', '.git', 'secrets', '.tools', 'dist', 'build', 'out', 'coverage', '.nyc_output', '.next', '.nuxt', '.output', '.cache', '.turbo', 'target', 'vendor', 'generated', '__generated__']);
// 除くファイル。.env で始まるファイルと鍵のファイルは、パスワードと鍵を持ちうるので開かない。
// 型定義(.d.ts)、圧縮したコード(.min.js)、依存の固定のファイル、生成したコード(名前に .generated. か .gen. を持つ)は、アカウントを書く元のファイルでないので読まない
const isSkippedFile = (name) => name.startsWith('.env') || /\.(pem|key)$/i.test(name) || /^id_(rsa|ed25519)/.test(name)
  || /\.d\.[cm]?ts$/i.test(name) || /\.min\.js$/i.test(name) || /^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock)$/i.test(name) || /\.(generated|gen)\./i.test(name);
// 読む形式。アカウントを書く seed、fixture、設定、設計書の形式に限る
const EXT = /\.(sql|json|ya?ml|ts|tsx|js|jsx|mjs|cjs|md)$/i;
// パスか中身に持つ語。大文字と小文字を区別せずに探す。日本語だけで書いた設計書の表も見落とさないように、日本語の語も探す
const WORD = /seed|fixture|user|account|role|アカウント|ユーザー|利用者|ログイン|パスワード|権限|ロール/i;
// 中身を読む大きさの上限。生成物の大きなファイルで止まらないようにする
const MAX_BYTES = 2 * 1024 * 1024;
// 文字の並びをコードポイントの順で比べる(2 回流したときに同じ並びにするため)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 読むファイルの上限。実行者が step 3-3 の出力を全文読める量にするため
export const MAX_READ_FILES = 30;
export const MAX_READ_BYTES = 300 * 1024;
// 利用者を表す表と欄の名前の語。点数を付けるときに使う。書き方が大文字か小文字かはアプリごとに違うので、区別せずに探す
const USER_TABLE = /user|account|member|staff|login|operator|employee|person/i;
const ID_HEAD = /\bid\b|login|user|email|mail|account|ログイン|ユーザー|アカウント|メール|利用者/i;
const ROLE_OR_PASS_HEAD = /pass|role|permission|権限|ロール|役割|パスワード/i;
// JSON、YAML、JavaScript の欄(名前のあとに : が来る形)だけを数え、文の中の語を数えないようにする
const ID_KEY = /["']?(login_?id|loginId|login|user_?name|username|email|account)["']?\s*:/i;
const ROLE_KEY = /["']?(roles?|permissions?|password)["']?\s*:/i;

// ファイルのアカウントの行らしさの点数。表の見出しに ID と権限かパスワードを持つ、利用者の表への INSERT を持つ、などで追加する
export function scoreFile(rel, text) {
  let score = 0;
  // seed と fixture は、フォルダの名前にもファイルの名前にも付くので、パスの全体から大文字と小文字を区別せずに探す
  if (/seed|fixture/i.test(rel)) score += 2;
  if (USER_TABLE.test(path.basename(rel))) score += 1;
  if (text === null) return score;
  // アカウントの書き方は形式ごとに違うので、拡張子で分けて点数を付ける
  if (/\.sql$/i.test(rel)) {
    // 表の名前は、` " [ ] で囲む書き方と、スキーマの名前を . でつなぐ書き方があるので、その字も名前に含める
    for (const m of text.matchAll(/insert\s+into\s+([`"[\]\w.]+)/gi)) if (USER_TABLE.test(m[1])) { score += 5; break; }
    for (const m of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([`"[\]\w.]+)/gi)) if (USER_TABLE.test(m[1])) { score += 2; break; }
  }
  // 設計書の利用者は表で書くことが多いので、Markdown では表の見出しだけを見る
  if (/\.md$/i.test(rel)) {
    // Markdown の表の見出しの行(| で始まり、次の行が |--- の行)に、ID の語と、権限かパスワードの語の両方があるか。改行が CRLF のファイルも同じ行に分ける
    const lines = text.split(/\r?\n/);
    if (lines.some((l, i) => /^\s*\|/.test(l) && /^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1] || '') && ID_HEAD.test(l) && ROLE_OR_PASS_HEAD.test(l))) score += 5;
  }
  // コードは、利用者のデータでない型や画面の欄も同じ名前を持つので、JSON と YAML より点数を低くする
  if (/\.(json|ya?ml)$/i.test(rel) && ID_KEY.test(text) && ROLE_KEY.test(text)) score += 4;
  if (/\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(rel) && ID_KEY.test(text) && ROLE_KEY.test(text)) score += 2;
  return score;
}

// 列挙したファイルから読むファイルを選ぶ。全部が上限の中なら全部を選び、超えるときは点数の高い順(同じ点数はパスの順)に上限まで選ぶ
export function selectFiles(repo, files) {
  const root = path.resolve(repo);
  const all = files.map((rel) => {
    const full = path.join(root, rel);
    const bytes = fs.statSync(full).size;
    return { path: rel, bytes, score: scoreFile(rel, bytes > MAX_BYTES ? null : fs.readFileSync(full, 'utf8')) };
  });
  const total = all.reduce((n, f) => n + f.bytes, 0);
  if (all.length <= MAX_READ_FILES && total <= MAX_READ_BYTES) return { files: all.map((f) => f.path), notSelected: [] };
  // 点数の高いファイルから上限まで選ぶため。同じ点数は、流すたびに同じ順になるように、パスの順にする
  const ranked = [...all].sort((a, b) => b.score - a.score || byText(a.path, b.path));
  const picked = [];
  const notSelected = [];
  let sum = 0;
  for (const f of ranked) {
    let reason = null;
    if (f.score < 3) reason = 'アカウントの行らしさの点数が 3 より小さい';
    else if (picked.length >= MAX_READ_FILES) reason = `読むファイルの上限の ${MAX_READ_FILES} 件を超える`;
    else if (sum + f.bytes > MAX_READ_BYTES) reason = `読む大きさの上限の ${MAX_READ_BYTES} バイトを超える`;
    if (reason) { notSelected.push({ ...f, reason }); continue; }
    picked.push(f.path);
    sum += f.bytes;
  }
  // 実行者が読む順を、流すたびに同じにするため、パスの順に戻す
  return { files: picked.sort(byText), notSelected };
}

export function listAccountFiles(repo, outDir) {
  const root = path.resolve(repo);
  const skipOut = outDir ? path.resolve(outDir) : null;
  const found = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (skipOut && (full === skipOut || full.startsWith(skipOut + path.sep))) continue;
      if (ent.isDirectory()) {
        if (!SKIP_DIRS.has(ent.name)) walk(full);
        continue;
      }
      if (!ent.isFile() || isSkippedFile(ent.name) || !EXT.test(ent.name)) continue;
      // OS が違っても同じ形のパスを出すため、Windows の \ の区切りを / にそろえる
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (WORD.test(rel)) { found.push(rel); continue; }
      if (fs.statSync(full).size > MAX_BYTES) continue;
      if (WORD.test(fs.readFileSync(full, 'utf8'))) found.push(rel);
    }
  };
  walk(root);
  // フォルダを読む順は OS で違うので、一覧を同じ順にするため
  return found.sort(byText);
}

// --out のときに一時フォルダに書く、読むファイルの一覧の全文のファイルの名前
export const LIST_FILE = '読むファイルの一覧.json';

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const o = args.indexOf('--out');
  const tmp = o >= 0 ? args[o + 1] : undefined;
  const [repo, outDir, ...extra] = o >= 0 ? [...args.slice(0, o), ...args.slice(o + 2)] : args;
  if (!repo || extra.length > 0 || (o >= 0 && (!tmp || !fs.existsSync(tmp) || !fs.statSync(tmp).isDirectory()))) {
    console.error('理由: 引数が、node scripts/list-account-files.mjs "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] [--out "<一時フォルダのパス>"] の形でないか、--out のフォルダがない。');
    console.error('ユーザーが次にすること: アプリのリポジトリのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    console.error(`理由: ${repo} はフォルダでない。`);
    console.error('ユーザーが次にすること: アプリのリポジトリのフォルダのパスを確かめてから、もう一度実行する。');
    process.exit(2);
  }
  let found, files, notSelected;
  try {
    found = listAccountFiles(repo, outDir);
    ({ files, notSelected } = selectFiles(repo, found));
  } catch (e) {
    // 読めない所を飛ばすと、そこにある利用者が抜けたまま一覧ができるので、止まってユーザーに知らせる
    console.error(`理由: アプリのリポジトリの中に、読めないフォルダかファイルがある(${e.code || e.name}${e.path ? `: ${e.path}` : ''})。`);
    console.error('ユーザーが次にすること: そのフォルダかファイルを読める権限にするか、アプリのリポジトリの外へ移してから、もう一度依頼する。');
    process.exit(2);
  }
  if (tmp) {
    // 長い一覧は一時フォルダに書き、標準出力には、読むファイルと件数と、選ばなかったファイルのフォルダごとの数だけを出す
    const full = path.join(tmp, LIST_FILE);
    stopOnShapeError(() => writeShaped(full, { files, notSelected }));
    const byFolder = {};
    for (const f of notSelected) { const top = f.path.includes('/') ? f.path.split('/')[0] + '/' : '(直下)'; byFolder[top] = (byFolder[top] || 0) + 1; }
    const bytes = files.reduce((n, rel) => n + fs.statSync(path.join(path.resolve(repo), rel)).size, 0);
    // フォルダごとの数は、流すたびに同じ表示にするため、フォルダの名前の順に並べる。fullList のパスは、OS が違っても同じ形にするため、区切りを / にそろえる
    console.log(JSON.stringify({ files, count: { found: found.length, selected: files.length, notSelected: notSelected.length }, bytes, notSelectedByFolder: Object.fromEntries(Object.entries(byFolder).sort((a, b) => byText(a[0], b[0]))), limits: { files: MAX_READ_FILES, bytes: MAX_READ_BYTES }, fullList: full.split(path.sep).join('/') }, null, 2));
  } else console.log(JSON.stringify({ files }, null, 2));
  if (files.length === 0) {
    console.error('理由: 既存のアカウントが見つからない。');
    console.error('ユーザーが次にすること: seed か fixture か設計書にアカウントの行を持つリポジトリのパスを確かめてから、もう一度依頼する。');
    process.exit(1);
  }
}
