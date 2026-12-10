#!/usr/bin/env node
// 目的: 読み取り専用の接続で DB のカタログ(PostgreSQL と MySQL は information_schema の columns、SQLite は sqlite_master と pragma table_info)を読み、表の名前と、表ごとの列の名前(パスワード、ハッシュ、トークン、秘密の値の名前の列を除く)の一覧を、DB の利用者の表と列の対応の閉じた選択肢に足すために書く。
// 引数: "<DB の種類(PostgreSQL、MySQL、SQLite)>" "<接続の文字列を持つ環境変数の名前>" "<ツールのフォルダ>" "<一時フォルダのパス>" ["<アプリのリポジトリのパス>"]
// 読むもの: 環境変数 <接続の文字列を持つ環境変数の名前>(値は出さない)、<ツールのフォルダ>/node_modules/ の DB のドライバ、DB のカタログ(表と列の名前だけで、行の値は読まない)
// 書くもの: <一時フォルダのパス>/DB の表と列の一覧.json({"tables":[{"table":<表の名前>,"columns":[<列の名前>...]}...]})。標準出力には、アプリのリポジトリのパスがないときは同じ JSON を、あるときは、リポジトリの SQL のファイルの表と列の一覧にカタログの一覧を足した JSON を出す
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
  const text = JSON.stringify({ tables }, null, 2);
  fs.writeFileSync(path.join(tmp, CATALOG_FILE), text + '\n');
  // アプリのリポジトリのパスがあるときは、実行者が 2 つの一覧を手で足さずに済むように、足した一覧を出す
  console.log(repo ? JSON.stringify({ tables: tablesWithCatalog(repo, tmp) }, null, 2) : text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main(process.argv.slice(2));
