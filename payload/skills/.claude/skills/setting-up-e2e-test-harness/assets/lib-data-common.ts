export type Value = string | number | boolean | null;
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
}
