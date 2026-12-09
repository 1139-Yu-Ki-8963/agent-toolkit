#!/usr/bin/env node
// prep/data.ts の印の間に、テスト用の DB の汎用の操作(insertRows、selectRows、countWhere、listColumns、updateRows、deleteRows)を書く。
// 使い方: node write-db-crud.mjs <e2e のフォルダ> <sqlite か postgres>
// 終了コード: 0 は書けた、2 は呼び出しの誤りか、印が片方だけか順が逆か 2 組以上あるか、書けないとき。印の外の行は変えない。
// 書く TypeScript は、node が型を外してそのまま流せる形(enum、namespace、引数のプロパティを使わない)で、テンプレートの文字列を使わない。
import fs from 'node:fs';
import path from 'node:path';

const [dir, kind] = process.argv.slice(2);
const usage = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!dir || !['sqlite', 'postgres'].includes(kind)) usage('write-db-crud.mjs <e2e のフォルダ> <sqlite か postgres>');
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) usage(`フォルダがない: ${dir}`);
const BEGIN = '// ── 汎用の DB の操作(write-db-crud.mjs が書く。手で直さない) ──';
const END = '// ── 汎用の DB の操作、ここまで ──';

// DB の種類によらない型と、名前と値の逃がしと、where の組み立てと、6 つの操作。crudRun、crudStarts、CRUD_COLUMNS_SQL は、DB の種類ごとの部分が持つ。
const COMMON = String.raw`export type Value = string | number | boolean | null;
export type Row = Record<string, Value>;
export type Where = Record<string, Value | { prefix: string }>;
export type Column = { name: string; type: string; nullable: boolean };
function crudName(n: string): string {
  if (typeof n !== 'string' || n === '' || n.includes('\u0000')) throw new Error('表か列の名前が使えない: ' + String(n));
  return '"' + n.replaceAll('"', '""') + '"';
}
function crudValue(v: unknown): Value {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return v as Value;
  throw new Error('値は、文字、有限の数、真偽、null のどれか: ' + String(v));
}
const crudReason = (e: unknown): string => (e instanceof Error ? e.message : String(e)).trim();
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
      const sql = (lit: (v: Value) => string) => (cols.length === 0 ? 'INSERT INTO ' + crudName(table) + ' DEFAULT VALUES RETURNING *' : 'INSERT INTO ' + crudName(table) + ' (' + cols.map(crudName).join(', ') + ') VALUES (' + cols.map((c) => lit(crudValue(row[c]))).join(', ') + ') RETURNING *');
      inserted.push(crudRun(db, sql)[0]);
    } catch (e) { failed.push({ index, row, reason: crudReason(e) }); }
  });
  return { inserted, failed };
}
export function selectRows(db: Db, table: string, where?: Where): Row[] {
  return crudRun(db, (lit) => 'SELECT * FROM ' + crudName(table) + crudWhere(where, lit, false));
}
export function countWhere(db: Db, table: string, where?: Where): number {
  return Number(crudRun(db, (lit) => 'SELECT count(*) AS n FROM ' + crudName(table) + crudWhere(where, lit, false))[0].n);
}
export function listColumns(db: Db): Record<string, Column[]> {
  const out: Record<string, Column[]> = {};
  for (const r of crudRun(db, () => CRUD_COLUMNS_SQL)) (out[String(r.tbl)] ??= []).push({ name: String(r.name), type: String(r.type), nullable: Boolean(r.nullable) });
  return out;
}
export function updateRows(db: Db, table: string, changes: { where: Where; values: Row }[]): { changed: number[]; failed: { index: number; change: { where: Where; values: Row }; reason: string }[] } {
  const changed: number[] = [];
  const failed: { index: number; change: { where: Where; values: Row }; reason: string }[] = [];
  changes.forEach((change, index) => {
    changed[index] = 0;
    try {
      const keys = Object.keys(change?.values ?? {});
      if (keys.length === 0) throw new Error('values が空の更新は受け付けない');
      changed[index] = crudRun(db, (lit) => 'UPDATE ' + crudName(table) + ' SET ' + keys.map((k) => crudName(k) + ' = ' + lit(crudValue(change.values[k]))).join(', ') + crudWhere(change.where, lit, true) + ' RETURNING 1 AS one').length;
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
      deleted[index] = crudRun(db, (lit) => 'DELETE FROM ' + crudName(table) + crudWhere(where, lit, true) + ' RETURNING 1 AS one').length;
    } catch (e) { failed.push({ index, where, reason: crudReason(e) }); }
  });
  return { deleted, failed };
}`;

// sqlite: node:sqlite の束縛で値を渡し、1 回の操作ごとにファイルを開いて閉じる。
const SQLITE = String.raw`import { DatabaseSync as CrudDatabaseSync } from 'node:sqlite';
export type Db = { kind: 'sqlite'; file: string };
const crudStarts = (col: string, lit: string): string => 'instr(' + col + ', ' + lit + ') = 1';
const CRUD_COLUMNS_SQL = 'SELECT m.name AS tbl, p.name AS name, p.type AS type, (p."notnull" = 0) AS nullable FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = \'table\' AND m.name NOT LIKE \'sqlite_%\' ORDER BY m.name, p.cid';
function crudRun(db: Db, build: (lit: (v: Value) => string) => string): Row[] {
  if (db?.kind !== 'sqlite' || typeof db.file !== 'string') throw new Error('db は { kind: \'sqlite\', file } の形にする');
  const params: (string | number | null)[] = [];
  const sql = build((v) => { params.push(v === true ? 1 : v === false ? 0 : v); return '?'; });
  const conn = new CrudDatabaseSync(db.file);
  try {
    conn.prepare('PRAGMA foreign_keys = ON').run();
    return conn.prepare(sql).all(...params).map((r) => ({ ...r }) as Row);
  } finally { conn.close(); }
}`;

// postgres: psql を引数の配列で流し、SQL を標準入力で送り、結果を JSON で読む。名前は二重引用符、文字の値は、値の中にない乱数の印のドル引用にする。
const POSTGRES = String.raw`import { spawnSync as crudSpawnSync } from 'node:child_process';
import { randomBytes as crudRandomBytes } from 'node:crypto';
export type Db = { kind: 'postgres'; psql: string[] };
const crudStarts = (col: string, lit: string): string => 'strpos(' + col + '::text, ' + lit + ') = 1';
const CRUD_COLUMNS_SQL = 'SELECT c.table_name AS tbl, c.column_name AS name, c.data_type AS type, (c.is_nullable = \'YES\') AS nullable FROM information_schema.columns c JOIN information_schema.tables b ON b.table_schema = c.table_schema AND b.table_name = c.table_name WHERE b.table_type = \'BASE TABLE\' AND c.table_schema = current_schema() ORDER BY c.table_name, c.ordinal_position';
function crudLiteral(v: Value): string {
  if (v === null) return 'NULL';
  if (typeof v !== 'string') return String(v);
  if (v.includes('\u0000')) throw new Error('postgres は、文字の値の中の NUL の字を持てない');
  let tag = '';
  do tag = '$e2e_' + crudRandomBytes(8).toString('hex') + '$'; while (v.includes(tag));
  return tag + v + tag;
}
function crudRun(db: Db, build: (lit: (v: Value) => string) => string): Row[] {
  if (db?.kind !== 'postgres' || !Array.isArray(db.psql) || db.psql.length === 0) throw new Error('db は { kind: \'postgres\', psql: [コマンド, ...引数] } の形にする');
  const sql = 'SET client_encoding = \'UTF8\';\nWITH x AS (' + build(crudLiteral) + ') SELECT coalesce(json_agg(t), \'[]\'::json) FROM (SELECT * FROM x) t;\n';
  const r = crudSpawnSync(db.psql[0], [...db.psql.slice(1), '-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(String(r.stderr || 'psql の終了コード ' + r.status).trim());
  return JSON.parse(String(r.stdout).trim() || '[]') as Row[];
}`;

const block = [BEGIN, kind === 'sqlite' ? SQLITE : POSTGRES, COMMON, END].join('\n');
const file = path.join(dir, 'prep', 'data.ts');
try {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const a = before.indexOf(BEGIN);
  const b = before.indexOf(END);
  if ((a < 0) !== (b < 0) || b < a || before.indexOf(BEGIN, a + 1) >= 0 || before.indexOf(END, b + 1) >= 0) usage('prep/data.ts の印が、片方だけか、順が逆か、2 組以上ある(印を 1 組に直してから流す)');
  const after = a < 0 ? before + (before === '' ? '' : before.endsWith('\n') ? '\n' : '\n\n') + block + '\n' : before.slice(0, a) + block + before.slice(b + END.length);
  fs.writeFileSync(file, after);
  console.log(`書いた: prep/data.ts(${kind}。${a < 0 ? '末尾に足した' : '印の間を書き換えた'})`);
} catch (e) {
  usage(`prep/data.ts を書けない: ${e.message}`);
}
