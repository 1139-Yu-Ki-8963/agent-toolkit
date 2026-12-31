import { spawnSync as crudSpawnSync } from 'node:child_process';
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
}
