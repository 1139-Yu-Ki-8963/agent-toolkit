#!/usr/bin/env node
// 目的: 読み取り専用の接続で DB のカタログ(PostgreSQL と MySQL は information_schema の columns、SQLite は sqlite_master と pragma table_info)を読み、表の名前と、表ごとの列の名前(パスワード、ハッシュ、トークン、秘密の値の名前の列を除く)の一覧を、DB の利用者の表と列の対応の閉じた選択肢に足すために書き、標準出力には、表の件数と、利用者の表の候補とその列の名前だけの要約を出す。
// 引数: "<DB の種類(PostgreSQL、MySQL、SQLite)>" "<接続の文字列を持つ環境変数の名前>" "<ツールのフォルダ>" "<一時フォルダのパス>" ["<アプリのリポジトリのパス>"]
// 読むもの: 環境変数 <接続の文字列を持つ環境変数の名前>(値は出さない)、<ツールのフォルダ>/node_modules/ の DB のドライバ、DB のカタログ(表と列の名前だけで、行の値は読まない)、アプリのリポジトリのパスがあるときは、list-account-files.mjs と同じ決まりで列挙した SQL のファイル(表と列の名前だけを取る)
// 書くもの: <一時フォルダのパス>/DB の表と列の一覧.json({"tables":[{"table":<表の名前>,"columns":[<列の名前>...]}...]}。表と列の一覧の全文は、このファイルにだけ書く)。標準出力には、要約の JSON({"tableCount":<表の件数>,"candidates":[{"table":<表の名前>,"columns":[<列の名前>...]}...],"fullList":<DB の表と列の一覧.json のパス>})を出す。候補が 30 件を超えるときは、候補の表の名前だけを出し、"columnsOmitted":true と、候補の表と列の名前を 1 つ 40 KB 以下で 1000 行以下に分けて書いた <一時フォルダのパス>/利用者の表の候補-<3 桁の番号>.json のパスの一覧 "candidateFiles" を足す(前の回の分けたファイルは先に消す)。表の件数と候補は、アプリのリポジトリのパスがないときはカタログの一覧から、あるときは、リポジトリの SQL のファイルの表と列の一覧にカタログの一覧を足した一覧から決める。候補は、表の名前か列の名前がログインする人を表す表とする
// 終了コード: 0 は読んだ(0 件を含む)。1 は環境変数がないか、接続かカタログの問い合わせに失敗した。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { kindOf, loadDriver } from './read-db-users.mjs';
import { IDENT, SECRET_NAME, CATALOG_FILE, tablesWithCatalog } from './list-account-files.mjs';

// 文字の並びをコードポイントの順で比べる(2 回流したときに同じ並びにするため)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 表の名前と列の名前の組の並びを、表ごとに、秘密の値の列と形の違う名前を除いた一覧にする
export function tablesOfCatalog(pairs) {
  const into = new Map();
  for (const { table, column } of pairs) {
    const t = String(table);
    const c = String(column);
    if (!IDENT.test(t) || !IDENT.test(c) || SECRET_NAME.test(c)) continue;
    if (!into.has(t)) into.set(t, new Set());
    into.get(t).add(c);
  }
  return [...into.keys()].sort(byText).map((table) => ({ table, columns: [...into.get(table)].sort(byText) }));
}

// ログインする人を表す表の名前の語。スキーマを除いた表の名前を . と _ で区切った語の 1 つが、この語と同じときに当たる(authors や account_id を持つ表を候補にしないため)
const USER_TABLE_WORD = /^(users?|accounts?|members?|staff|staffs|logins?|auth|persons?|people|employees?|operators?|admins?|customers?|profiles?)$/i;
// ログインに使う識別子の列の名前。_id で終わる、ほかの表を指す列は除く
const LOGIN_COLUMN = /^(login.*|.*_login|.*user_?name|sign_?in.*|e_?mail|e_?mail_address)$/i;
// 標準出力に列の名前まで出す候補の件数の上限。超えるときは、候補の表の名前だけを出す(標準出力を小さく保つため)
export const CANDIDATE_LIMIT = 30;

// 表と列の一覧から、表の名前か列の名前がログインする人を表す表(利用者の表の候補)を選ぶ(標準出力に全文を出さずに、問い 7 で見る表を絞るため)
export function candidateTables(tables) {
  const userTable = (name) => String(name).split('.').pop().split('_').some((w) => USER_TABLE_WORD.test(w));
  return (tables || []).filter((t) => userTable(t.table) || (t.columns || []).some((c) => !/_id$/i.test(c) && LOGIN_COLUMN.test(c)));
}

// 候補の表と列の名前を書く、分けたファイルの名前の頭と、1 つの大きさ(UTF-8 のバイト)と行の数の上限
export const CANDIDATE_PREFIX = '利用者の表の候補-';
export const CANDIDATE_BYTES = 40 * 1024;
export const CANDIDATE_LINES = 1000;

// 候補の表と列の名前を、1 行に 1 つの表の JSON の配列にして、1 つ 40 KB 以下で 1000 行以下のファイルに分けて dir に書き、書いたファイルのパスの配列を返す
// (候補が上限を超えて標準出力に列の名前を出さないときも、実行者が全文のファイルを読まずに、候補の表の列の名前を得られるようにするため)
export function writeCandidateFiles(dir, candidates) {
  for (const f of fs.readdirSync(dir)) if (f.startsWith(CANDIDATE_PREFIX) && f.endsWith('.json')) fs.rmSync(path.join(dir, f), { force: true });
  const bytes = (s) => Buffer.byteLength(s, 'utf8') + 2;
  const parts = [];
  let part = [];
  let size = 4;
  for (const t of candidates) {
    const line = JSON.stringify({ table: t.table, columns: t.columns });
    if (part.length > 0 && (size + bytes(line) > CANDIDATE_BYTES || part.length + 3 > CANDIDATE_LINES)) { parts.push(part); part = []; size = 4; }
    part.push(line);
    size += bytes(line);
  }
  if (part.length > 0) parts.push(part);
  return parts.map((p, i) => {
    const file = path.join(dir, `${CANDIDATE_PREFIX}${String(i + 1).padStart(3, '0')}.json`);
    fs.writeFileSync(file, `[\n${p.join(',\n')}\n]\n`);
    return path.resolve(file).split(path.sep).join('/');
  });
}

// 標準出力に出す要約。表の件数と、利用者の表の候補とその列の名前と、全文のファイルのパス
// 候補が上限を超えるときは、候補の表の名前だけを出し、columnsOmitted を true にし、候補の表と列の名前を書いた分けたファイルのパスを candidateFiles に出す(dir があるときだけ書く)
export function summaryOf(tables, fullList, dir = null) {
  const candidates = candidateTables(tables);
  if (candidates.length > CANDIDATE_LIMIT) {
    return { tableCount: tables.length, candidates: candidates.map((t) => ({ table: t.table })), columnsOmitted: true, candidateFiles: dir ? writeCandidateFiles(dir, candidates) : [], fullList };
  }
  return { tableCount: tables.length, candidates, fullList };
}

// PostgreSQL の表の名前。既定のスキーマ public の表は名前だけ、ほかのスキーマの表は「<スキーマ>.<表>」にする(基盤が持つ auth.users のような表を見分けるため)
export const pgName = (schema, table) => (schema === 'public' ? table : `${schema}.${table}`);

export async function readCatalog(kind, url, toolsDir) {
  if (kind === 'SQLite') {
    const Database = loadDriver(toolsDir, 'better-sqlite3');
    // 環境変数の値は、SQLite のファイルのパスか、file: か sqlite: で始まるパスとする
    const file = url.replace(/^(file|sqlite):(\/\/)?/, '');
    const db = new Database(file, { readonly: true, fileMustExist: true });
    try {
      // sqlite_ で始まる表は SQLite が持つ表なので除く
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
      const pairs = [];
      for (const { name } of tables) {
        if (!IDENT.test(name) || name.includes('.')) continue;
        // 表の名前は、問い合わせの文に埋めずに、プレースホルダの値で渡す
        for (const col of db.prepare('SELECT name FROM pragma_table_info(?)').all(name)) pairs.push({ table: name, column: col.name });
      }
      return tablesOfCatalog(pairs);
    } finally { db.close(); }
  }
  if (kind === 'PostgreSQL') {
    const { Client } = loadDriver(toolsDir, 'pg');
    const c = new Client({ connectionString: url });
    await c.connect();
    try {
      await c.query('BEGIN READ ONLY');
      // pg_catalog と information_schema は DB が持つ表なので除く
      const r = await c.query("SELECT table_schema, table_name, column_name FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY table_schema, table_name, ordinal_position");
      await c.query('ROLLBACK');
      return tablesOfCatalog(r.rows.map((x) => ({ table: pgName(x.table_schema, x.table_name), column: x.column_name })));
    } finally { await c.end(); }
  }
  const mysql = loadDriver(toolsDir, 'mysql2/promise');
  const conn = await mysql.createConnection(url);
  try {
    await conn.query('START TRANSACTION READ ONLY');
    // 接続の文字列が指すデータベースの表だけを読む。列の名前の大文字と小文字が版で変わるので、別名を付ける
    const [rows] = await conn.query('SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() ORDER BY table_name, ordinal_position');
    await conn.query('ROLLBACK');
    return tablesOfCatalog(rows.map((x) => ({ table: x.t, column: x.c })));
  } finally { await conn.end(); }
}

async function main(args) {
  const [kindText, envName, toolsDir, tmp, repo, ...extra] = args;
  if (!kindText || !envName || !toolsDir || !tmp || extra.length > 0) {
    console.error('理由: 引数が、node scripts/read-db-catalog.mjs "<DB の種類>" "<環境変数の名前>" "<ツールのフォルダ>" "<一時フォルダのパス>" ["<アプリのリポジトリのパス>"] の形でない。');
    console.error('ユーザーが次にすること: 4 つか 5 つの引数を渡して、もう一度実行する。');
    process.exit(2);
  }
  const kind = kindOf(kindText);
  if (!kind) {
    console.error(`理由: DB の種類 ${kindText} は PostgreSQL、MySQL、SQLite のどれでもない。`);
    console.error('ユーザーが次にすること: DB の種類を PostgreSQL、MySQL、SQLite のどれかにした接続の方法を渡して、もう一度依頼する。');
    process.exit(2);
  }
  if (!fs.existsSync(tmp) || !fs.statSync(tmp).isDirectory()) {
    console.error(`理由: ${tmp} はフォルダでない。`);
    console.error('ユーザーが次にすること: 一時フォルダのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  const url = process.env[envName];
  if (!url) {
    console.error(`理由: 環境変数 ${envName} がない。`);
    console.error(`ユーザーが次にすること: 接続の文字列を環境変数 ${envName} に入れてから、もう一度実行する。`);
    process.exit(1);
  }
  let tables;
  try { tables = await readCatalog(kind, url, toolsDir); } catch (e) {
    // エラーの文は接続の文字列を持ちうるので出さず、エラーの種類の名前と番号だけを出す
    console.error(`理由: DB に接続できないか、カタログの問い合わせに失敗した(${e.code || e.name})。`);
    console.error(`ユーザーが次にすること: 環境変数 ${envName} と DB の接続と、ツールのフォルダのドライバを確かめてから、もう一度実行する。`);
    process.exit(1);
  }
  const full = path.join(tmp, CATALOG_FILE);
  fs.writeFileSync(full, JSON.stringify({ tables }, null, 2) + '\n');
  // 表の多い DB でも標準出力を小さく保つため、全文はファイルにだけ書き、標準出力には要約だけを出す
  // アプリのリポジトリのパスがあるときは、実行者が 2 つの一覧を手で足さずに済むように、足した一覧から要約を作る
  console.log(JSON.stringify(summaryOf(repo ? tablesWithCatalog(repo, tmp) : tables, full.split(path.sep).join('/'), tmp), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
