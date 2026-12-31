import { spawnSync as crudSpawnSync } from 'node:child_process';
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
}
