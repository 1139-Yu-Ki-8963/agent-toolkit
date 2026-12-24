#!/usr/bin/env node
// 目的: lib/data.ts の全体を、info/準備情報.json の データ.db.kind に合う 4 つの DB(sqlite、postgres、mysql、sqlserver)の汎用の操作(insertRows、selectRows、countWhere、listColumns、maxOf、updateRows、deleteRows)で作り直す。プロジェクトが持つ lib/data.ts は上書きしない。--compare のときは、書かずに、今の中身と比べた結果だけを出す
// 引数: [--compare] "<e2e のフォルダ>" <sqlite か postgres か mysql か sqlserver>。4 つ以外の DB は、スキルは lib/data.ts を書かず、プロジェクトが書く
// 読むもの: <e2e のフォルダ>/lib/data.ts(あるときだけ。頭にプロジェクトが持つ行があるか、前の版の印があるか、中身が同じかを見る)
// 書くもの: <e2e のフォルダ>/lib/data.ts(--compare のときは書かず、「同じ: lib/data.ts」「違う: lib/data.ts」「ない: lib/data.ts」の 1 行を標準出力に出す。プロジェクトが持つ lib/data.ts は書かないので「同じ」、前の版の印を持つ lib/data.ts は「違う」とし、どちらも終了コード 0)
// 終了コード: 0 は書けたか、中身が同じで書かなかった。2 は呼び出しの誤りか、書けない。5 はプロジェクトが持つ lib/data.ts なので書かなかった。6 は lib/data.ts に前の版の印があるので書かなかった。2 と 5 と 6 は、標準エラーに理由と直し方を出す
// 書く TypeScript は、node が型を外してそのまま実行できる形(enum、namespace、引数のプロパティを使わない)で、テンプレートの文字列を使わない。
import fs from 'node:fs';
import path from 'node:path';

// lib/data.ts を書ける DB の種類を、汎用の操作を持つ 4 つに決めるため
const KINDS = ['sqlite', 'postgres', 'mysql', 'sqlserver'];
// --compare は、書く前に比べる step が、書かずに比べた結果だけを得るため
const compare = process.argv[2] === '--compare';
const [dir, kind] = process.argv.slice(compare ? 3 : 2);
const usage = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
if (!dir || !KINDS.includes(kind)) usage('e2e のフォルダか DB の種類が渡されていない', `node write-db-crud.mjs [--compare] "<e2e のフォルダ>" <${KINDS.join(' か ')}> の形で実行し直す(4 つ以外の DB は、スキルが lib/data.ts を書かないので、プロジェクトが書き、頭の 2 行目を「// プロジェクトが持つ。スキルは上書きしない」にする)`);
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) usage(`フォルダがない: ${dir}`, 'アプリのリポジトリの e2e/ のパスを渡して実行し直す');
// 頭の 2 行。1 行目は雛形の名前と版、2 行目は持ち主。2 行目がプロジェクトの行のファイルは、プロジェクトが書いたので上書きしない。4 つ以外の DB は、スキルが書かず、プロジェクトが書いて 2 行目をプロジェクトの行にする。
export const VERSION = '2.0.0';
export const HEAD = ['// 雛形: lib/data.ts(write-db-crud.mjs) ' + VERSION, '// スキルが作り直す。手で直さない。4 つ以外の DB は、スキルが書かず、プロジェクトが書き、この行を「// プロジェクトが持つ。スキルは上書きしない」にする'];
export const PROJECT_LINE = '// プロジェクトが持つ。スキルは上書きしない';
// 前の版が lib/data.ts の中に書いた区間の始めと終わりの印。印の外の行は前の版が変えなかったので、アプリ用の関数が残っている
export const OLD_MARKS = ['// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──', '// ── 汎用の DB の操作、ここまで ──'];

// DB の種類によらない型と、値の確かめと、where の組み立てと、7 つの操作。
// DB の種類ごとの部分は、crudName(列の名前の逃がし)、crudTable(表の名前の逃がし。「<スキーマ>.<表>」は「.」で分けて 1 つずつ逃がす)、crudStarts(頭の一致)、CRUD_COLUMNS_SQL(表と列の一覧。列ごとに、既定の値を持つか dflt と、文字の長さの上限 len も読む)、crudRows(読む文)、crudInsert(1 行の作成)、crudChange(1 つの更新か削除)を持つ。
const COMMON = String.raw`export type Value = string | number | boolean | null;
export type Row = Record<string, Value>;
export type Where = Record<string, Value | { prefix: string }>;
export type Column = { name: string; type: string; nullable: boolean; primaryKey: boolean; hasDefault: boolean; maxLength: number | null };
function crudValue(v: unknown): Value {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return v as Value;
  throw new Error('値は、文字、有限の数、真偽、null のどれか: ' + String(v));
}
const crudReason = (e: unknown): string => (e instanceof Error ? e.message : String(e)).trim();
const crudBool = (v: unknown): boolean => v === true || v === 1 || v === '1' || v === 't';
const crudLength = (v: unknown): number | null => { const n = v === null || v === undefined || v === '' ? NaN : Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
function crudWhere(where: Where | undefined, lit: (v: Value) => string, need: boolean): string {
  const parts = Object.entries(where ?? {}).map(([k, v]) => {
    if (v !== null && typeof v === 'object') {
      if (typeof (v as { prefix: unknown }).prefix !== 'string' || (v as { prefix: string }).prefix === '') throw new Error('列 ' + k + ' の prefix は、1 文字以上の文字にする');
      return crudStarts(crudName(k), lit((v as { prefix: string }).prefix));
    }
    const x = crudValue(v);
    return x === null ? crudName(k) + ' IS NULL' : crudName(k) + ' = ' + lit(x);
  });
  if (need && parts.length === 0) throw new Error('空の where は受け付けない(表のすべての行を変えるか消すため)');
  return parts.length > 0 ? ' WHERE ' + parts.join(' AND ') : '';
}
export function insertRows(db: Db, table: string, rows: Row[]): { inserted: Row[]; failed: { index: number; row: Row; reason: string }[] } {
  const inserted: Row[] = [];
  const failed: { index: number; row: Row; reason: string }[] = [];
  rows.forEach((row, index) => {
    try {
      const cols = Object.keys(row ?? {});
      cols.forEach((c) => crudValue(row[c]));
      inserted.push(crudInsert(db, table, cols, row));
    } catch (e) { failed.push({ index, row, reason: crudReason(e) }); }
  });
  return { inserted, failed };
}
export function selectRows(db: Db, table: string, where?: Where): Row[] {
  return crudRows(db, (lit) => 'SELECT * FROM ' + crudTable(table) + crudWhere(where, lit, false));
}
export function countWhere(db: Db, table: string, where?: Where): number {
  return Number(crudRows(db, (lit) => 'SELECT count(*) AS n FROM ' + crudTable(table) + crudWhere(where, lit, false))[0].n);
}
export function listColumns(db: Db): Record<string, Column[]> {
  const out: Record<string, Column[]> = {};
  for (const r of crudRows(db, () => CRUD_COLUMNS_SQL)) (out[String(r.tbl)] ??= []).push({ name: String(r.name), type: String(r.type), nullable: crudBool(r.nullable), primaryKey: crudBool(r.pk), hasDefault: crudBool(r.dflt), maxLength: crudLength(r.len) });
  return out;
}
export function maxOf(db: Db, table: string, column: string): number | null {
  const v = crudRows(db, () => 'SELECT max(' + crudName(column) + ') AS m FROM ' + crudTable(table))[0]?.m;
  const n = v === null || v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
}
export function updateRows(db: Db, table: string, changes: { where: Where; values: Row }[]): { changed: number[]; failed: { index: number; change: { where: Where; values: Row }; reason: string }[] } {
  const changed: number[] = [];
  const failed: { index: number; change: { where: Where; values: Row }; reason: string }[] = [];
  changes.forEach((change, index) => {
    changed[index] = 0;
    try {
      const keys = Object.keys(change?.values ?? {});
      if (keys.length === 0) throw new Error('values が空の更新は受け付けない');
      changed[index] = crudChange(db, table, (lit) => ({ head: 'UPDATE ' + crudTable(table) + ' SET ' + keys.map((k) => crudName(k) + ' = ' + lit(crudValue(change.values[k]))).join(', '), where: crudWhere(change.where, lit, true) }));
    } catch (e) { failed.push({ index, change, reason: crudReason(e) }); }
  });
  return { changed, failed };
}
export function deleteRows(db: Db, table: string, wheres: Where[]): { deleted: number[]; failed: { index: number; where: Where; reason: string }[] } {
  const deleted: number[] = [];
  const failed: { index: number; where: Where; reason: string }[] = [];
  wheres.forEach((where, index) => {
    deleted[index] = 0;
    try {
      deleted[index] = crudChange(db, table, (lit) => ({ head: 'DELETE FROM ' + crudTable(table), where: crudWhere(where, lit, true) }));
    } catch (e) { failed.push({ index, where, reason: crudReason(e) }); }
  });
  return { deleted, failed };
}`;

// 二重引用符の名前と RETURNING を持つ DB(sqlite と postgres)の、名前の逃がしと、1 行の作成と、1 つの更新か削除。
const RETURNING = String.raw`function crudName(n: string): string {
  if (typeof n !== 'string' || n === '' || n.includes('\u0000')) throw new Error('表か列の名前が使えない: ' + String(n));
  return '"' + n.replaceAll('"', '""') + '"';
}
function crudInsert(db: Db, table: string, cols: string[], row: Row): Row {
  return crudRows(db, (lit) => (cols.length === 0 ? 'INSERT INTO ' + crudTable(table) + ' DEFAULT VALUES RETURNING *' : 'INSERT INTO ' + crudTable(table) + ' (' + cols.map(crudName).join(', ') + ') VALUES (' + cols.map((c) => lit(row[c])).join(', ') + ') RETURNING *'))[0];
}
function crudChange(db: Db, table: string, build: (lit: (v: Value) => string) => { head: string; where: string }): number {
  return crudRows(db, (lit) => { const s = build(lit); return s.head + s.where + ' RETURNING 1 AS one'; }).length;
}`;

// sqlite: node:sqlite の束縛で値を渡し、1 回の操作ごとにファイルを開いて閉じる。文字の型(型の名前が CHAR、CLOB、TEXT を含む)の長さの上限は、型の名前の「(<数>)」から読む。
const SQLITE = String.raw`import { DatabaseSync as CrudDatabaseSync } from 'node:sqlite';
export type Db = { kind: 'sqlite'; file: string };
const crudTable = (t: string): string => crudName(t);
const crudStarts = (col: string, lit: string): string => 'instr(' + col + ', ' + lit + ') = 1';
// 整数の主キーのように、既定の値を書かなくても DB が値を入れる列を、既定の値を持つ列として返すため
const CRUD_COLUMNS_SQL = 'SELECT m.name AS tbl, p.name AS name, p.type AS type, (p."notnull" = 0) AS nullable, (p.pk > 0) AS pk, ((p.dflt_value IS NOT NULL) OR (p.pk = 1 AND upper(p.type) = \'INTEGER\' AND (SELECT count(*) FROM pragma_table_info(m.name) q WHERE q.pk > 0) = 1 AND upper(m.sql) NOT LIKE \'%WITHOUT ROWID%\')) AS dflt, (CASE WHEN (upper(p.type) LIKE \'%CHAR%\' OR upper(p.type) LIKE \'%CLOB%\' OR upper(p.type) LIKE \'%TEXT%\') AND instr(p.type, \'(\') > 0 THEN CAST(trim(substr(p.type, instr(p.type, \'(\') + 1)) AS INTEGER) END) AS len FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = \'table\' AND m.name NOT LIKE \'sqlite_%\' ORDER BY m.name, p.cid';
function crudRows(db: Db, build: (lit: (v: Value) => string) => string): Row[] {
  if (db?.kind !== 'sqlite' || typeof db.file !== 'string') throw new Error('db は { kind: \'sqlite\', file } の形にする');
  const params: (string | number | null)[] = [];
  const sql = build((v) => { params.push(v === true ? 1 : v === false ? 0 : v); return '?'; });
  const conn = new CrudDatabaseSync(db.file);
  try {
    conn.prepare('PRAGMA foreign_keys = ON').run();
    return conn.prepare(sql).all(...params).map((r) => ({ ...r }) as Row);
  } finally { conn.close(); }
}`;

// postgres: psql を引数の配列で実行し、SQL を標準入力で送り、結果を JSON で読む。文字の値は、値の中にない乱数の印のドル引用にする。
const POSTGRES = String.raw`import { spawnSync as crudSpawnSync } from 'node:child_process';
import { randomBytes as crudRandomBytes } from 'node:crypto';
export type Db = { kind: 'postgres'; psql: string[] };
function crudTable(t: string): string { return (typeof t === 'string' ? t.split('.') : [t]).map((p) => crudName(p)).join('.'); }
const crudStarts = (col: string, lit: string): string => 'strpos(' + col + '::text, ' + lit + ') = 1';
// 「<スキーマ>.<表>」の形で返し、今のスキーマの表だけは名前だけにして、ほかの操作に渡す表の名前とそろえる
const CRUD_COLUMNS_SQL = 'SELECT (CASE WHEN c.table_schema = current_schema() THEN c.table_name ELSE c.table_schema || \'.\' || c.table_name END) AS tbl, c.column_name AS name, c.data_type AS type, (c.is_nullable = \'YES\') AS nullable, EXISTS (SELECT 1 FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k ON k.constraint_schema = t.constraint_schema AND k.constraint_name = t.constraint_name WHERE t.constraint_type = \'PRIMARY KEY\' AND t.table_schema = c.table_schema AND t.table_name = c.table_name AND k.column_name = c.column_name) AS pk, (c.column_default IS NOT NULL OR c.is_identity = \'YES\' OR c.is_generated = \'ALWAYS\') AS dflt, c.character_maximum_length AS len FROM information_schema.columns c JOIN information_schema.tables b ON b.table_schema = c.table_schema AND b.table_name = c.table_name WHERE b.table_type = \'BASE TABLE\' AND c.table_schema NOT IN (\'pg_catalog\', \'information_schema\', \'pg_toast\') AND c.table_schema NOT LIKE \'pg_temp_%\' AND c.table_schema NOT LIKE \'pg_toast_temp_%\' ORDER BY c.table_schema, c.table_name, c.ordinal_position';
function crudLiteral(v: Value): string {
  if (v === null) return 'NULL';
  if (typeof v !== 'string') return String(v);
  if (v.includes('\u0000')) throw new Error('postgres は、文字の値の中の NUL の字を持てない');
  let tag = '';
  do tag = '$e2e_' + crudRandomBytes(8).toString('hex') + '$'; while (v.includes(tag));
  return tag + v + tag;
}
function crudRows(db: Db, build: (lit: (v: Value) => string) => string): Row[] {
  if (db?.kind !== 'postgres' || !Array.isArray(db.psql) || db.psql.length === 0) throw new Error('db は { kind: \'postgres\', psql: [コマンド, ...引数] } の形にする');
  const sql = 'SET client_encoding = \'UTF8\';\nWITH x AS (' + build(crudLiteral) + ') SELECT coalesce(json_agg(t), \'[]\'::json) FROM (SELECT * FROM x) t;\n';
  // maxBuffer(1 << 28 = 256 MB): DB の CLI は選んだ行を全部出すので、テストの行が多い表でも Node の既定の 1 MB で切れないようにする
  const r = crudSpawnSync(db.psql[0], [...db.psql.slice(1), '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(String(r.stderr || 'psql の終了コード ' + r.status).trim());
  return JSON.parse(String(r.stdout).trim() || '[]') as Row[];
}`;

// mysql(MariaDB を含む): mysql か mariadb のクライアントを引数の配列で実行し、SQL を標準入力で送り、結果を XML で読む。
// 名前は逆引用符、文字の値は、UTF-8 の 16 進の字(CONVERT(X'…' USING utf8mb4))にする。RETURNING がないので、作成は主キーで読み直し、更新と削除は先に数える。
// 下の文字列の正規表現は、mysql の XML の出力の文字参照を元の字に戻し、最後の結果の行と列の値(NULL を含む)を取り出すためのもの
const MYSQL = String.raw`import { spawnSync as crudSpawnSync } from 'node:child_process';
export type Db = { kind: 'mysql'; mysql: string[] };
function crudName(n: string): string {
  if (typeof n !== 'string' || n === '' || n.includes('\u0000')) throw new Error('表か列の名前が使えない: ' + String(n));
  const q = String.fromCharCode(96);
  return q + n.replaceAll(q, q + q) + q;
}
function crudLiteral(v: Value): string {
  if (v === null) return 'NULL';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(v);
  return 'CONVERT(X\'' + Buffer.from(v, 'utf8').toString('hex') + '\' USING utf8mb4)';
}
function crudParts(t: string): string[] {
  const p = typeof t === 'string' ? t.split('.') : [t];
  if (p.length > 2) throw new Error('表の名前は、<表> か <データベース>.<表> の形にする: ' + String(t));
  return p;
}
const crudTable = (t: string): string => crudParts(t).map((p) => crudName(p)).join('.');
const crudStarts = (col: string, lit: string): string => 'INSTR(CAST(CONVERT(' + col + ' USING utf8mb4) AS BINARY), CAST(' + lit + ' AS BINARY)) = 1';
// 「<スキーマ>.<表>」の形で返し、今のスキーマの表だけは名前だけにして、ほかの操作に渡す表の名前とそろえる
const CRUD_COLUMNS_SQL = 'SELECT IF(c.TABLE_SCHEMA = DATABASE(), c.TABLE_NAME, CONCAT(c.TABLE_SCHEMA, \'.\', c.TABLE_NAME)) AS tbl, c.COLUMN_NAME AS name, c.COLUMN_TYPE AS type, (c.IS_NULLABLE = \'YES\') AS nullable, (c.COLUMN_KEY = \'PRI\') AS pk, ((c.COLUMN_DEFAULT IS NOT NULL AND c.COLUMN_DEFAULT <> \'NULL\') OR c.EXTRA LIKE \'%auto_increment%\' OR c.EXTRA LIKE \'%GENERATED%\') AS dflt, (CASE WHEN c.DATA_TYPE IN (\'char\', \'varchar\') THEN c.CHARACTER_MAXIMUM_LENGTH END) AS len FROM information_schema.COLUMNS c JOIN information_schema.TABLES b ON b.TABLE_SCHEMA = c.TABLE_SCHEMA AND b.TABLE_NAME = c.TABLE_NAME WHERE b.TABLE_TYPE = \'BASE TABLE\' AND c.TABLE_SCHEMA NOT IN (\'mysql\', \'information_schema\', \'performance_schema\', \'sys\') ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION';
// mysql の --xml の出力は、値の記号を文字参照にするので、元の字に戻す
const crudXml = (s: string): string => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => (e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'amp' ? '&' : e === 'quot' ? '"' : e === 'apos' ? '\'' : String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))));
// SQL の文を実行し、最後の結果の表の行を返す。値は、文字か null で返る。
function crudRun(db: Db, sql: string): Row[] {
  if (db?.kind !== 'mysql' || !Array.isArray(db.mysql) || db.mysql.length === 0) throw new Error('db は { kind: \'mysql\', mysql: [コマンド, ...引数] } の形にする');
  // maxBuffer(1 << 28 = 256 MB): DB の CLI は選んだ行を全部出すので、テストの行が多い表でも Node の既定の 1 MB で切れないようにする
  const r = crudSpawnSync(db.mysql[0], [...db.mysql.slice(1), '--batch', '--xml', '--default-character-set=utf8mb4'], { input: sql + ';\n', encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    const lines = String(r.stderr || 'mysql の終了コード ' + r.status).split('\n');
    throw new Error((lines.some((l) => l.startsWith('ERROR')) ? lines.filter((l) => l.startsWith('ERROR')) : lines).join('\n').trim());
  }
  const sets = String(r.stdout).split('<resultset ');
  const last = sets.length > 1 ? sets[sets.length - 1] : '';
  // --xml の出力を、行と欄ごとの値に分け、値なし(xsi:nil)と空の字を見分けるため
  return [...last.matchAll(/<row>([\s\S]*?)<\/row>/g)].map((m) => {
    const row: Row = {};
    for (const f of m[1].matchAll(/<field name="([^"]*)"(?: xsi:nil="true" \/>|>([\s\S]*?)<\/field>)/g)) row[crudXml(f[1])] = f[2] === undefined ? null : crudXml(f[2]);
    return row;
  });
}
function crudRows(db: Db, build: (lit: (v: Value) => string) => string): Row[] {
  return crudRun(db, build(crudLiteral));
}
const crudKeys = new Map<string, { name: string; auto: boolean }[]>();
function crudInsert(db: Db, table: string, cols: string[], row: Row): Row {
  const tp = crudParts(table);
  const id = JSON.stringify([db.mysql, table]);
  // 追加した行を読み直すのに使う主キーの列と、DB が番号を付ける列を知るため
  if (!crudKeys.has(id)) crudKeys.set(id, crudRun(db, 'SELECT COLUMN_NAME AS name, (EXTRA LIKE \'%auto_increment%\') AS auto FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ' + (tp.length > 1 ? crudLiteral(tp[0]) : 'DATABASE()') + ' AND TABLE_NAME = ' + crudLiteral(tp[tp.length - 1]) + ' AND COLUMN_KEY = \'PRI\' ORDER BY ORDINAL_POSITION').map((k) => ({ name: String(k.name), auto: crudBool(k.auto) })));
  const keys = crudKeys.get(id) ?? [];
  const ins = 'INSERT INTO ' + crudTable(table) + ' (' + cols.map(crudName).join(', ') + ') VALUES (' + cols.map((c) => crudLiteral(row[c])).join(', ') + ')';
  // 主キーの値が行にあるか、自動の番号の列のときだけ、DB の行を読み直す。主キーで決まらない表は、追加した行の値を返す。
  const found = keys.length > 0 && keys.every((k) => cols.includes(k.name) || k.auto);
  if (!found) { crudRun(db, ins); return { ...row }; }
  return crudRun(db, ins + ';\nSELECT * FROM ' + crudTable(table) + ' WHERE ' + keys.map((k) => crudName(k.name) + (cols.includes(k.name) ? ' <=> ' + crudLiteral(row[k.name]) : ' = LAST_INSERT_ID()')).join(' AND '))[0];
}
function crudChange(db: Db, table: string, build: (lit: (v: Value) => string) => { head: string; where: string }): number {
  const s = build(crudLiteral);
  return Number(crudRun(db, 'SELECT count(*) INTO @e2e_n FROM ' + crudTable(table) + s.where + ';\n' + s.head + s.where + ';\nSELECT @e2e_n AS n')[0].n);
}`;

// sqlserver: sqlcmd を引数の配列で実行し、SQL を標準入力で送り、結果を FOR JSON の 1 つの値で読む。
// 名前は角かっこ、文字の値は N'…'(改行は NCHAR(10) と NCHAR(13) でつなぎ、sqlcmd の GO と : の行を作らない)にする。作成は OUTPUT INSERTED.* を一時の表に入れて読み、更新と削除は @@ROWCOUNT を数にする。
// 下の文字列の正規表現は、NUL と改行を持つ表や列の名前を断り、文字の値を改行の字の前後で分けるためのもの
const SQLSERVER = String.raw`import { spawnSync as crudSpawnSync } from 'node:child_process';
export type Db = { kind: 'sqlserver'; sqlcmd: string[] };
function crudName(n: string): string {
  // 改行を持つ名前は、sqlcmd が行ごとに読むので、文の途中で切れる
  if (typeof n !== 'string' || n === '' || /[\u0000\r\n]/.test(n)) throw new Error('表か列の名前が使えない: ' + String(n));
  return '[' + n.replaceAll(']', ']]') + ']';
}
function crudLiteral(v: Value): string {
  if (v === null) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return String(v);
  if (v.includes('\u0000')) throw new Error('sqlserver は、文字の値の中の NUL の字を受け付けない(sqlcmd が送れない)');
  // sqlcmd は、長い入力の行を途中で切るので、文字の値を 200 字ごとの N'…' に分け、行を変えてつなぐ。
  const parts: string[] = [];
  // sqlcmd は、文字の値の中の改行を入力の行の終わりと読むので、改行だけを NCHAR に置き換えられるように分ける
  for (const p of v.split(/(\r|\n)/).filter((x) => x !== '')) {
    if (p === '\n' || p === '\r') { parts.push(p === '\n' ? 'NCHAR(10)' : 'NCHAR(13)'); continue; }
    const cs = Array.from(p);
    for (let i = 0; i < cs.length; i += 200) parts.push('N\'' + cs.slice(i, i + 200).join('').replaceAll('\'', '\'\'') + '\'');
  }
  if (parts.length === 0) return 'N\'\'';
  return parts.length === 1 ? parts[0] : '(CAST(N\'\' AS nvarchar(max))\n+ ' + parts.join('\n+ ') + ')';
}
function crudParts(t: string): string[] {
  const p = typeof t === 'string' ? t.split('.') : [t];
  if (p.length > 2) throw new Error('表の名前は、<表> か <スキーマ>.<表> の形にする: ' + String(t));
  return p;
}
const crudTable = (t: string): string => crudParts(t).map((p) => crudName(p)).join('.');
const crudStarts = (col: string, lit: string): string => 'CHARINDEX(' + lit + ', CAST(' + col + ' AS nvarchar(max)) COLLATE Latin1_General_BIN2) = 1';
// 「<スキーマ>.<表>」の形で返し、今のスキーマの表だけは名前だけにして、ほかの操作に渡す表の名前とそろえる
const CRUD_COLUMNS_SQL = 'SELECT (CASE WHEN c.TABLE_SCHEMA = SCHEMA_NAME() THEN c.TABLE_NAME ELSE c.TABLE_SCHEMA + \'.\' + c.TABLE_NAME END) AS tbl, c.COLUMN_NAME AS name, c.DATA_TYPE AS type, CAST(CASE WHEN c.IS_NULLABLE = \'YES\' THEN 1 ELSE 0 END AS bit) AS nullable, CAST(CASE WHEN EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS t JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE k ON k.CONSTRAINT_SCHEMA = t.CONSTRAINT_SCHEMA AND k.CONSTRAINT_NAME = t.CONSTRAINT_NAME WHERE t.CONSTRAINT_TYPE = \'PRIMARY KEY\' AND t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND k.COLUMN_NAME = c.COLUMN_NAME) THEN 1 ELSE 0 END AS bit) AS pk, CAST(CASE WHEN c.DATA_TYPE IN (\'timestamp\', \'rowversion\') OR c.COLUMN_DEFAULT IS NOT NULL OR COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + \'.\' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, \'IsIdentity\') = 1 OR COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + \'.\' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, \'IsComputed\') = 1 THEN 1 ELSE 0 END AS bit) AS dflt, CASE WHEN c.CHARACTER_MAXIMUM_LENGTH > 0 THEN c.CHARACTER_MAXIMUM_LENGTH END AS len FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES b ON b.TABLE_SCHEMA = c.TABLE_SCHEMA AND b.TABLE_NAME = c.TABLE_NAME WHERE b.TABLE_TYPE = \'BASE TABLE\' AND c.TABLE_SCHEMA NOT IN (\'INFORMATION_SCHEMA\', \'sys\') ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION';
// SQL の文を実行し、最後の文が返した FOR JSON の値を行の配列にする。
function crudRun(db: Db, sql: string): Row[] {
  if (db?.kind !== 'sqlserver' || !Array.isArray(db.sqlcmd) || db.sqlcmd.length === 0) throw new Error('db は { kind: \'sqlserver\', sqlcmd: [コマンド, ...引数] } の形にする');
  // maxBuffer(1 << 28 = 256 MB): DB の CLI は選んだ行を全部出すので、テストの行が多い表でも Node の既定の 1 MB で切れないようにする
  const r = crudSpawnSync(db.sqlcmd[0], [...db.sqlcmd.slice(1), '-b', '-r', '1', '-x', '-I', '-y', '0', '-f', '65001'], { input: 'SET NOCOUNT ON;\nSET XACT_ABORT ON;\n' + sql + ';\n', encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(String(r.stderr || r.stdout || 'sqlcmd の終了コード ' + r.status).trim());
  const out = String(r.stdout).trim().split('\n').pop()?.trim() ?? '';
  return out === '' || out === 'NULL' ? [] : (JSON.parse(out) as Row[]);
}
function crudRows(db: Db, build: (lit: (v: Value) => string) => string): Row[] {
  return crudRun(db, 'SELECT (' + build(crudLiteral) + ' FOR JSON PATH, INCLUDE_NULL_VALUES) AS j');
}
function crudInsert(db: Db, table: string, cols: string[], row: Row): Row {
  const t = crudTable(table);
  const ins = cols.length === 0 ? 'INSERT INTO ' + t + ' OUTPUT INSERTED.* INTO #e2e_x DEFAULT VALUES' : 'INSERT INTO ' + t + ' (' + cols.map(crudName).join(', ') + ') OUTPUT INSERTED.* INTO #e2e_x VALUES (' + cols.map((c) => crudLiteral(row[c])).join(', ') + ')';
  // UNION ALL で作る一時の表は、自動の番号の性質を持たないので、OUTPUT の値をそのまま受ける。
  return crudRun(db, 'SELECT TOP 0 * INTO #e2e_x FROM ' + t + ' UNION ALL SELECT TOP 0 * FROM ' + t + ';\n' + ins + ';\nSELECT (SELECT * FROM #e2e_x FOR JSON PATH, INCLUDE_NULL_VALUES) AS j')[0];
}
function crudChange(db: Db, table: string, build: (lit: (v: Value) => string) => { head: string; where: string }): number {
  const s = build(crudLiteral);
  return Number(crudRun(db, 'DECLARE @e2e_n int;\n' + s.head + s.where + ';\nSET @e2e_n = @@ROWCOUNT;\nSELECT (SELECT @e2e_n AS n FOR JSON PATH) AS j')[0].n);
}`;

// RETURNING を持つ sqlite と postgres だけに、二重引用符の名前と RETURNING の部分を追加するため
const PARTS = { sqlite: [SQLITE, RETURNING], postgres: [POSTGRES, RETURNING], mysql: [MYSQL], sqlserver: [SQLSERVER] };
// 頭の 2 行、DB の種類ごとの部分、DB の種類によらない部分の順に並べ、頭の行で持ち主を見分けられるようにするため
const after = [...HEAD, ...PARTS[kind], COMMON].join('\n') + '\n';
const file = path.join(dir, 'lib', 'data.ts');
const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (compare) {
  const project = before.split('\n').slice(0, 5).some((l) => l.trim() === PROJECT_LINE);
  const old = before.split('\n').some((l) => OLD_MARKS.includes(l.trim()));
  console.log(!fs.existsSync(file) ? 'ない: lib/data.ts' : project ? '同じ: lib/data.ts(プロジェクトが持つ。書かない)' : old ? '違う: lib/data.ts(前の版の印を持つ)' : before === after ? '同じ: lib/data.ts' : '違う: lib/data.ts');
  process.exit(0);
}
// 頭の 5 行のどれかにプロジェクトの行があれば、プロジェクトが持つファイルとして書かない。
if (before.split('\n').slice(0, 5).some((l) => l.trim() === PROJECT_LINE)) {
  console.error('書かなかった: lib/data.ts はプロジェクトが持つ(頭に「' + PROJECT_LINE + '」の行がある)。汎用の操作の 7 つの関数を、プロジェクトの lib/data.ts が書き出すかは、準備の検査 crud で確かめる。直し方: スキルに書かせるときは、頭の行を消して実行し直す。プロジェクトが持つままにするときは、何もせずに次へ進む');
  process.exit(5);
}
// 前の版の印があると、全体を作り直すときに印の外のアプリ用の関数が消えるので、書かずに止める。
const oldMark = before.split('\n').map((l) => l.trim()).find((l) => OLD_MARKS.includes(l));
if (oldMark !== undefined) {
  console.error('前の版の印: ' + oldMark + '。印の外の行を lib/services/app-data.ts に移してから流し直す。直し方: リファレンス「準備のファイルの書き方」の章「古い方法」の手順で、lib/data.ts を移して消してから、同じコマンドを実行し直す');
  process.exit(6);
}
if (before === after) { console.log(`変更なし: lib/data.ts(${kind})`); process.exit(0); }
try {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, after);
  console.log(`書いた: lib/data.ts(${kind}。全体を作り直した)`);
} catch (e) {
  usage(`lib/data.ts を書けない(${e.message})`, 'e2e/lib/ の書き込みの権限を直して実行し直す');
}
