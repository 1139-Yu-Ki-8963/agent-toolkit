import { spawnSync as crudSpawnSync } from 'node:child_process';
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
}
