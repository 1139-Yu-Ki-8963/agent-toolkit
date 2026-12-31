import { DatabaseSync as CrudDatabaseSync } from 'node:sqlite';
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
}
