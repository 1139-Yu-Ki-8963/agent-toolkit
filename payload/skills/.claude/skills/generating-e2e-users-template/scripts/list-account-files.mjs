#!/usr/bin/env node
// 目的: アプリのリポジトリの全階層から、名前か中身に seed、fixture、user、account、role と、日本語の語(アカウント、ユーザー、利用者、ログイン、パスワード、権限、ロール)を持つファイルを、除くフォルダとファイルを除いて列挙し、アカウントの行らしさで点数を付け、読む件数と大きさの上限の中で読むファイルを選び、列挙した SQL のファイルの表と列の名前の一覧(DB の利用者の表と列の対応の閉じた選択肢)と一緒に JSON で出す。ほかのスクリプトは、関数 tablesWithCatalog で、この一覧に read-db-catalog.mjs が書いた DB のカタログの一覧を追加して使う。
// 引数: "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] ["<DB の種類か なし>"] [--out "<一時フォルダのパス>"](出力先のフォルダは、列挙から除く。3 つ目は、確定した依頼の読んでよい DB の接続の方法の DB の種類か「なし」で、0 件のときの終了コードを決める。--out があるときは、全文の JSON を一時フォルダに書き、標準出力に要約を出す)
// 読むもの: <アプリのリポジトリのパス> の下の、読む形式(SQL、JSON、YAML、TypeScript か JavaScript のコード、Markdown)のファイルの名前と中身(中身は出さず、点数を付ける形と、SQL のファイルの表と列の名前だけを取る)
// 書くもの: --out がないときは、なし(標準出力に {"files":[<読むファイルの相対パス>...],"tables":[{"table":<表の名前>,"columns":[<列の名前>...]}...]} を出す。名前を、英数字でない字(_ など)と大文字の始まりで区切った語(名前の末尾の数字は除く)のどれかがパスワードを表す語(password、passwd、pwd、pass、pw)の列か、名前が password か passwd を含む列を持つ表は、その列の名前を出さずに "hasPasswordColumn":true を持つ)。--out があるときは、<一時フォルダのパス>/読むファイルの一覧.json(files、選ばなかったファイルの点数と大きさと理由の notSelected、tables)と、標準出力の要約({"files","count","bytes","notSelectedByFolder","limits","fullList"})
// 終了コード: 0 は列挙した(3 つ目の引数がないときは 0 件を含む)。1 は 0 件で、3 つ目の引数が「なし」(標準エラーに理由とユーザーが次にすることを出す)。3 は 0 件で、3 つ目の引数が DB の種類(DB だけから集める)。2 は呼び出しの誤りか、アプリのリポジトリのパスがフォルダでない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 除くフォルダ。依存の部品、git の記録、パスワードを持つ secrets の中、スキルごとのツールの置き場は読まない
// ビルドの結果、カバレッジの結果、生成したコードのフォルダも、アカウントを書く元のファイルでないので読まない
const SKIP_DIRS = new Set(['node_modules', '.git', 'secrets', '.tools', 'dist', 'build', 'out', 'coverage', '.nyc_output', '.next', '.nuxt', '.output', '.cache', '.turbo', 'target', 'vendor', 'generated', '__generated__']);
// 除くファイル。.env で始まるファイルと鍵のファイルは、パスワードと鍵を持ちうるので開かない。
// 型定義(.d.ts)、圧縮したコード(.min.js)、依存の固定のファイル、生成したコード(名前に .generated. か .gen. を持つ)は、アカウントを書く元のファイルでないので読まない
const isSkippedFile = (name) => name.startsWith('.env') || /\.(pem|key)$/i.test(name) || /^id_(rsa|ed25519)/.test(name)
  || /\.d\.[cm]?ts$/i.test(name) || /\.min\.js$/i.test(name) || /^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock)$/i.test(name) || /\.(generated|gen)\./i.test(name);
// 読む形式。アカウントを書く seed、fixture、設定、設計書の形式に限る
const EXT = /\.(sql|json|ya?ml|ts|tsx|js|jsx|mjs|cjs|md)$/i;
// 名前か中身に持つ語。大文字と小文字を区別せずに探す。日本語だけで書いた設計書の表も見落とさないように、日本語の語も探す
const WORD = /seed|fixture|user|account|role|アカウント|ユーザー|利用者|ログイン|パスワード|権限|ロール/i;
// 中身を読む大きさの上限。生成物の大きなファイルで止まらないようにする
const MAX_BYTES = 2 * 1024 * 1024;
// 文字の並びをコードポイントの順で比べる(2 回流したときに同じ並びにするため)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// 表と列の名前の形。英数字と _ と、スキーマを区切る . だけを選択肢に入れる
export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
// パスワードと秘密の値の列の名前。選択肢に入れない
export const SECRET_NAME = /pass|pwd|secret|token|hash|salt|credential/i;
// パスワードを表す語。列の名前の末尾の数字を除き、英数字でない字と、大文字の始まりで語に分け、語のどれかがこの語の列を持つ表に hasPasswordColumn を付ける。
// 区切りのない名前(PASSWORDHASH、userpassword)のために、名前が password か passwd を含むときも付ける
// (問い 7 で、ログインのアカウントの表を見分けるため。password_hash、encrypted_password、pw_hash、password2、HTTPPassword は当て、名前の途中の数字では区切らないので pass1_score は当てず、合格のフラグ passed_flag、旅券の番号 passport_no、方位 compass_dir、トークンの列は当てない)
const PASSWORD_WORDS = new Set(['password', 'passwd', 'pwd', 'pass', 'pw']);
export const isPasswordColumn = (name) => /passw(or)?d/i.test(String(name)) || String(name).replace(/[0-9]+$/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).some((w) => PASSWORD_WORDS.has(w));
// CREATE TABLE の括弧の中で、列でない定義の頭の語
const NOT_COLUMN = /^(primary|foreign|unique|constraint|check|key|index)$/i;
// 名前を囲む引用の字(" と ` と [ ])を外す
const unquote = (s) => s.trim().replace(/[`"[\]]/g, '');

// 読むファイルの上限。実行者が step 3-3 の出力を全文読める量にするため
export const MAX_READ_FILES = 30;
export const MAX_READ_BYTES = 300 * 1024;
// 利用者を表す表と欄の名前の語。点数を付けるときに使う
const USER_TABLE = /user|account|member|staff|login|operator|employee|person/i;
const ID_HEAD = /\bid\b|login|user|email|mail|account|ログイン|ユーザー|アカウント|メール|利用者/i;
const ROLE_OR_PASS_HEAD = /pass|role|permission|権限|ロール|役割|パスワード/i;
const ID_KEY = /["']?(login_?id|loginId|login|user_?name|username|email|account)["']?\s*:/i;
const ROLE_KEY = /["']?(roles?|permissions?|password)["']?\s*:/i;

// ファイルのアカウントの行らしさの点数。表の見出しに ID と権限かパスワードを持つ、利用者の表への INSERT を持つ、などで追加する
export function scoreFile(rel, text) {
  let score = 0;
  if (/seed|fixture/i.test(rel)) score += 2;
  if (USER_TABLE.test(path.basename(rel))) score += 1;
  if (text === null) return score;
  if (/\.sql$/i.test(rel)) {
    for (const m of text.matchAll(/insert\s+into\s+([`"[\]\w.]+)/gi)) if (USER_TABLE.test(m[1])) { score += 5; break; }
    for (const m of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([`"[\]\w.]+)/gi)) if (USER_TABLE.test(m[1])) { score += 2; break; }
  }
  if (/\.md$/i.test(rel)) {
    // Markdown の表の見出しの行(| で始まり、次の行が |--- の行)に、ID の語と、権限かパスワードの語の両方があるか
    const lines = text.split(/\r?\n/);
    if (lines.some((l, i) => /^\s*\|/.test(l) && /^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1] || '') && ID_HEAD.test(l) && ROLE_OR_PASS_HEAD.test(l))) score += 5;
  }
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
// secret には、名前を、英数字でない字(_ など)と大文字の始まりで区切った語(名前の末尾の数字は除く)のどれかがパスワードを表す語(password、passwd、pwd、pass、pw)の列か、名前が password か passwd を含む列を持つ表の名前を集める(列の名前は一覧に出さない)
export function tablesOfSql(text, into = new Map(), secret = new Set()) {
  const add = (table, column) => {
    const t = unquote(table);
    const c = unquote(column);
    if (IDENT.test(t) && IDENT.test(c) && isPasswordColumn(c)) secret.add(t);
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
  const secret = new Set();
  for (const rel of files.filter((f) => /\.sql$/i.test(f))) {
    const full = path.join(path.resolve(repo), rel);
    if (fs.statSync(full).size > MAX_BYTES) continue;
    tablesOfSql(fs.readFileSync(full, 'utf8'), into, secret);
  }
  return tableEntries(into, secret);
}

// 表ごとの列の名前の集まりを、表の名前の順に、列の名前を文字の順に並べた一覧にする。名前を、英数字でない字(_ など)と大文字の始まりで区切った語(名前の末尾の数字は除く)のどれかがパスワードを表す語(password、passwd、pwd、pass、pw)の列か、名前が password か passwd を含む列を持つ表は、
// 列の名前を出さずに hasPasswordColumn を true にする(問い 7 で、利用者の表の候補からログインのアカウントの表を選ぶため)
export function tableEntries(into, secret = new Set()) {
  return [...into.keys()].sort(byText).map((table) => ({ table, columns: [...into.get(table)].sort(byText), ...(secret.has(table) ? { hasPasswordColumn: true } : {}) }));
}

// read-db-catalog.mjs が一時フォルダに書く、DB のカタログの表と列の一覧のファイルの名前
export const CATALOG_FILE = 'DB の表と列の一覧.json';
// --out のときに一時フォルダに書く、読むファイルの一覧の全文のファイルの名前
export const LIST_FILE = '読むファイルの一覧.json';

// 2 つの表と列の一覧を、表ごとに列の名前を重ねずにまとめ、表の名前の順に並べる
export function mergeTables(a, b) {
  const into = new Map();
  const secret = new Set();
  for (const t of [...(a || []), ...(b || [])]) {
    if (!t || !IDENT.test(String(t.table))) continue;
    if (!into.has(t.table)) into.set(t.table, new Set());
    if (t.hasPasswordColumn === true) secret.add(t.table);
    for (const c of t.columns || []) if (IDENT.test(String(c)) && !SECRET_NAME.test(String(c))) into.get(t.table).add(c);
  }
  return tableEntries(into, secret);
}

// アプリのリポジトリの SQL のファイルの表と列の一覧に、フォルダ dir にカタログのファイルがあれば、その表と列の一覧を追加する(閉じた選択肢を、step 3-2 と step 3-7 の一覧の和にするため)
export function tablesWithCatalog(repo, dir) {
  const fromFiles = listTables(repo, listAccountFiles(repo));
  const file = dir ? path.join(dir, CATALOG_FILE) : null;
  if (!file || !fs.existsSync(file)) return fromFiles;
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  return mergeTables(fromFiles, catalog.tables);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const o = args.indexOf('--out');
  const tmp = o >= 0 ? args[o + 1] : undefined;
  const [repo, outDir, db, ...extra] = o >= 0 ? [...args.slice(0, o), ...args.slice(o + 2)] : args;
  if (!repo || extra.length > 0 || (o >= 0 && (!tmp || !fs.existsSync(tmp) || !fs.statSync(tmp).isDirectory()))) {
    console.error('理由: 引数が、node scripts/list-account-files.mjs "<アプリのリポジトリのパス>" ["<出力先のフォルダ>"] ["<DB の種類か なし>"] [--out "<一時フォルダのパス>"] の形でないか、--out のフォルダがない。');
    console.error('ユーザーが次にすること: アプリのリポジトリのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    console.error(`理由: ${repo} はフォルダでない。`);
    console.error('ユーザーが次にすること: アプリのリポジトリのフォルダのパスを確かめてから、もう一度実行する。');
    process.exit(2);
  }
  const found = listAccountFiles(repo, outDir);
  const { files, notSelected } = selectFiles(repo, found);
  const tables = listTables(repo, found);
  if (tmp) {
    // 長い一覧は一時フォルダに書き、標準出力には、読むファイルと件数と、選ばなかったファイルのフォルダごとの数だけを出す
    const full = path.join(tmp, LIST_FILE);
    fs.writeFileSync(full, JSON.stringify({ files, notSelected, tables }, null, 2) + '\n');
    const byFolder = {};
    for (const f of notSelected) { const top = f.path.includes('/') ? f.path.split('/')[0] + '/' : '(直下)'; byFolder[top] = (byFolder[top] || 0) + 1; }
    const bytes = files.reduce((n, rel) => n + fs.statSync(path.join(path.resolve(repo), rel)).size, 0);
    console.log(JSON.stringify({ files, count: { found: found.length, selected: files.length, notSelected: notSelected.length, tables: tables.length }, bytes, notSelectedByFolder: Object.fromEntries(Object.entries(byFolder).sort((a, b) => byText(a[0], b[0]))), limits: { files: MAX_READ_FILES, bytes: MAX_READ_BYTES }, fullList: full.split(path.sep).join('/') }, null, 2));
  } else console.log(JSON.stringify({ files, tables }, null, 2));
  if (files.length === 0 && db === 'なし') {
    console.error('理由: 既存のアカウントが見つからない。');
    console.error('ユーザーが次にすること: seed か fixture か設計書にアカウントを持つリポジトリのパスか、DB の接続の方法を渡してから、もう一度実行する。');
    process.exit(1);
  }
  if (files.length === 0 && db !== undefined) process.exit(3);
}
