function crudName(n: string): string {
  if (typeof n !== 'string' || n === '' || n.includes('\u0000')) throw new Error('表か列の名前が使えない: ' + String(n));
  return '"' + n.replaceAll('"', '""') + '"';
}
function crudInsert(db: Db, table: string, cols: string[], row: Row): Row {
  return crudRows(db, (lit) => (cols.length === 0 ? 'INSERT INTO ' + crudTable(table) + ' DEFAULT VALUES RETURNING *' : 'INSERT INTO ' + crudTable(table) + ' (' + cols.map(crudName).join(', ') + ') VALUES (' + cols.map((c) => lit(row[c])).join(', ') + ') RETURNING *'))[0];
}
function crudChange(db: Db, table: string, build: (lit: (v: Value) => string) => { head: string; where: string }): number {
  return crudRows(db, (lit) => { const s = build(lit); return s.head + s.where + ' RETURNING 1 AS one'; }).length;
}
