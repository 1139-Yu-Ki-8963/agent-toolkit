#!/usr/bin/env node
// 目的: アプリのリポジトリの全階層から、名前か中身に seed、fixture、user、account、role を持つファイルを、除くフォルダとファイルを除いて列挙し、列挙した SQL のファイルの表と列の名前の一覧(DB の利用者の表と列の対応の閉じた選択肢)と一緒に JSON で出す。ほかのスクリプトは、関数 tablesWithCatalog で、この一覧に read-db-catalog.mjs が書いた DB のカタログの一覧を足して使う。
// 引数: "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] ["<DB の種類か なし>"](出力先のフォルダは、列挙から除く。3 つ目は、確定した依頼の読んでよい DB の接続の方法の DB の種類か「なし」で、0 件のときの終了コードを決める)
// 読むもの: <アプリのリポジトリのパス> の下の、読む形式(SQL、JSON、YAML、TypeScript か JavaScript のコード、Markdown)のファイルの名前と中身(中身は出さず、SQL のファイルからは表と列の名前だけを取る)
// 書くもの: なし(標準出力に {"files":[<アプリのリポジトリからの相対パス>...],"tables":[{"table":<表の名前>,"columns":[<列の名前>...]}...]} を出す)
// 終了コード: 0 は列挙した(3 つ目の引数がないときは 0 件を含む)。1 は 0 件で、3 つ目の引数が「なし」(標準エラーに理由とユーザーが次にすることを出す)。3 は 0 件で、3 つ目の引数が DB の種類(DB だけから集める)。2 は呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 除くフォルダ。依存の部品、git の記録、パスワードを持つ secrets の中、スキルごとのツールの置き場は読まない
const SKIP_DIRS = new Set(['node_modules', '.git', 'secrets', '.tools']);
// 除くファイル。.env で始まるファイルと鍵のファイルは、パスワードと鍵を持ちうるので開かない
const isSkippedFile = (name) => name.startsWith('.env') || /\.(pem|key)$/i.test(name) || /^id_(rsa|ed25519)/.test(name);
// 読む形式。アカウントを書く seed、fixture、設定、設計書の形式に限る
const EXT = /\.(sql|json|ya?ml|ts|tsx|js|jsx|mjs|cjs|md)$/i;
// 名前か中身に持つ語。大文字と小文字を区別せずに探す
const WORD = /seed|fixture|user|account|role/i;
// 中身を読む大きさの上限。生成物の大きなファイルで止まらないようにする
const MAX_BYTES = 2 * 1024 * 1024;
// 文字の並びをコードポイントの順で比べる(2 回流したときに同じ並びにするため)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 表と列の名前の形。英数字と _ と、スキーマを区切る . だけを選択肢に入れる
export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
// パスワードと秘密の値の列の名前。選択肢に入れない
export const SECRET_NAME = /pass|pwd|secret|token|hash|salt|credential/i;
// CREATE TABLE の括弧の中で、列でない定義の頭の語
const NOT_COLUMN = /^(primary|foreign|unique|constraint|check|key|index)$/i;
// 名前を囲む引用の字(" と ` と [ ])を外す
const unquote = (s) => s.trim().replace(/[`"[\]]/g, '');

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
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (WORD.test(rel)) { found.push(rel); continue; }
      if (fs.statSync(full).size > MAX_BYTES) continue;
      if (WORD.test(fs.readFileSync(full, 'utf8'))) found.push(rel);
    }
  };
  walk(root);
  return found.sort(byText);
}

// 括弧の深さを数えて、最上位の , で区切る(型の括弧 DECIMAL(10, 2) の中の , で切らないため)
function splitTop(text) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

// SQL の文から、CREATE TABLE の列の定義と、INSERT INTO <表> (<列>...) の列の並びを取り、表ごとに列の名前を重ねずに集める
export function tablesOfSql(text, into = new Map()) {
  const add = (table, column) => {
    const t = unquote(table);
    const c = unquote(column);
    if (!IDENT.test(t) || !IDENT.test(c) || SECRET_NAME.test(c)) return;
    if (!into.has(t)) into.set(t, new Set());
    into.get(t).add(c);
  };
  // CREATE TABLE [IF NOT EXISTS] <表> ( の形を探す。表の名前は引用の字と . を含んでよい
  const create = /create\s+table\s+(?:if\s+not\s+exists\s+)?([`"[\]\w.]+)\s*\(/gi;
  for (let m = create.exec(text); m; m = create.exec(text)) {
    // 開き括弧に対応する閉じ括弧までを、列の定義の並びとする
    let depth = 1;
    let i = create.lastIndex;
    for (; i < text.length && depth > 0; i += 1) {
      if (text[i] === '(') depth += 1;
      if (text[i] === ')') depth -= 1;
    }
    for (const def of splitTop(text.slice(create.lastIndex, i - 1))) {
      const head = def.trim().split(/\s+/)[0] || '';
      if (head && !NOT_COLUMN.test(head)) add(m[1], head);
    }
  }
  // INSERT INTO <表> (<列>, ...) の形を探す。列の並びの括弧の中だけを取る
  const insert = /insert\s+into\s+([`"[\]\w.]+)\s*\(([^)]*)\)/gi;
  for (let m = insert.exec(text); m; m = insert.exec(text)) for (const c of m[2].split(',')) add(m[1], c);
  return into;
}

// 列挙したファイルのうち SQL のファイルを読み、表の名前の順に、列の名前を文字の順に並べた一覧にする
export function listTables(repo, files) {
  const into = new Map();
  for (const rel of files.filter((f) => /\.sql$/i.test(f))) {
    const full = path.join(path.resolve(repo), rel);
    if (fs.statSync(full).size > MAX_BYTES) continue;
    tablesOfSql(fs.readFileSync(full, 'utf8'), into);
  }
  return [...into.keys()].sort(byText).map((table) => ({ table, columns: [...into.get(table)].sort(byText) }));
}

// read-db-catalog.mjs が一時フォルダに書く、DB のカタログの表と列の一覧のファイルの名前
export const CATALOG_FILE = 'DB の表と列の一覧.json';

// 2 つの表と列の一覧を、表ごとに列の名前を重ねずにまとめ、表の名前の順に並べる
export function mergeTables(a, b) {
  const into = new Map();
  for (const t of [...(a || []), ...(b || [])]) {
    if (!t || !IDENT.test(String(t.table))) continue;
    if (!into.has(t.table)) into.set(t.table, new Set());
    for (const c of t.columns || []) if (IDENT.test(String(c)) && !SECRET_NAME.test(String(c))) into.get(t.table).add(c);
  }
  return [...into.keys()].sort(byText).map((table) => ({ table, columns: [...into.get(table)].sort(byText) }));
}

// アプリのリポジトリの SQL のファイルの表と列の一覧に、フォルダ dir にカタログのファイルがあれば、その表と列の一覧を足す(閉じた選択肢を、step 3-2 と step 3-7 の一覧の和にするため)
export function tablesWithCatalog(repo, dir) {
  const fromFiles = listTables(repo, listAccountFiles(repo));
  const file = dir ? path.join(dir, CATALOG_FILE) : null;
  if (!file || !fs.existsSync(file)) return fromFiles;
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  return mergeTables(fromFiles, catalog.tables);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [repo, outDir, db, ...extra] = process.argv.slice(2);
  if (!repo || extra.length > 0) {
    console.error('理由: 引数が、node scripts/list-account-files.mjs "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] ["<DB の種類か なし>"] の形でない。');
    console.error('ユーザーが次にすること: アプリのリポジトリのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    console.error(`理由: ${repo} はフォルダでない。`);
    console.error('ユーザーが次にすること: アプリのリポジトリのフォルダのパスを確かめてから、もう一度実行する。');
    process.exit(2);
  }
  const files = listAccountFiles(repo, outDir);
  console.log(JSON.stringify({ files, tables: listTables(repo, files) }, null, 2));
  if (files.length === 0 && db === 'なし') {
    console.error('理由: 既存のアカウントが見つからない。');
    console.error('ユーザーが次にすること: seed か fixture か設計書にアカウントを持つリポジトリのパスか、DB の接続の方法を渡してから、もう一度実行する。');
    process.exit(1);
  }
  if (files.length === 0 && db !== undefined) process.exit(3);
}
