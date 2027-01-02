// 目的: 表の列から空の登録データを作り、埋めた行を 1 回のまとまりで DB に入れて、DB が断った理由を日本語で返す部品。合否は DB の制約とビューが決める
// 読むもの: <設計のフォルダ>/schema.sql と テスト計画書.sql(読むだけ)、登録データ、DB。 書くもの: 登録データ(ないとき)、DB(断られないときだけ)
import { toColumns } from './列の値.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';

export const q = (db, sql, ...a) => db.prepare(sql).all(...a);
export function openDesign(design, file) {
  const fresh = !fs.existsSync(file); const db = new DatabaseSync(file); db.exec('PRAGMA recursive_triggers = ON');
  if (fresh) db.exec(fs.readFileSync(path.join(design, 'schema.sql'), 'utf8'));
  if (!q(db, "SELECT 1 FROM sqlite_master WHERE name = 'test_plan'").length) db.exec(fs.readFileSync(path.join(design, 'テスト計画書.sql'), 'utf8'));
  db.exec('PRAGMA foreign_keys = ON'); return db;
}
// 列の一覧。自動で決まる列は出さない
const columns = (db, table, hidden) => q(db, `PRAGMA table_xinfo("${table}")`).filter((c) => !c.hidden && !hidden.includes(c.name));
function hint(db, table, c) {
  const sql = q(db, 'SELECT sql FROM sqlite_master WHERE name = ?', table)[0].sql;
  const list = new RegExp(`CHECK \\(\\s*${c.name} IN \\(([^)]*)\\)`).exec(sql)?.[1];
  return [c.notnull && c.dflt_value === null ? '必ず書く' : '当てはまるときに書く', c.type === 'INTEGER' ? '数' : '', list ? `選べる値: ${list.replaceAll("'", '')}` : ''].filter(Boolean).join('。');
}
// parts は [表, 表の日本語の名前, 出さない列] の一覧
export function blankForm(db, parts, head) {
  const out = ['// "" の所を埋める。使わない欄は "" のままにする。行は { } ごと追加する。// の行は説明', '{', ...head.map(([k, help]) => `  // ${help}\n  ${JSON.stringify(k)}: "",`)];
  parts.forEach(([table, label, hidden = []], i) => {
    const cols = columns(db, table, hidden);
    out.push(`  // 表 ${table}。${cols.map((c) => `${c.name}: ${hint(db, table, c)}`).join(' / ')}`);
    out.push(`  ${JSON.stringify(label)}: [{ ${cols.map((c) => `${JSON.stringify(c.name)}: ""`).join(', ')} }]${i < parts.length - 1 ? ',' : ''}`);
  });
  return `${[...out, '}'].join('\n')}\n`;
}
export const readForm = (f) => JSON.parse(fs.readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'));
// 空の欄は、列を書かない(DB の既定の値か NULL になる)。行の全部の欄が空なら、行を入れない
export const rowsOf = (list) => (list ?? []).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== '' && v !== null))).filter((r) => Object.keys(r).length);

export function explain(db, table, row, e, conditions = new Map()) {
  const m = e.message; let x;
  if ((x = /^NOT NULL constraint failed: \w+\.(\w+)/.exec(m))) return `必要な欄「${x[1]}」が空`;
  if (/^FOREIGN KEY/.test(m)) {
    for (const [, cols] of Map.groupBy(q(db, `PRAGMA foreign_key_list("${table}")`), (r) => r.id)) {
      const vals = cols.map((c) => row[c.from]); if (vals.some((v) => v === undefined)) continue;
      if (!db.prepare(`SELECT 1 FROM "${cols[0].table}" WHERE ${cols.map((c) => `"${c.to}" = ?`).join(' AND ')}`).get(...vals)) return `欄「${cols.map((c) => c.from).join('、')}」の値「${vals.join('、')}」が指す先が、表 ${cols[0].table} にない`;
    }
    return '指す先の行がない';
  }
  const name = /^CHECK constraint failed: (\w+)/.exec(m)?.[1] ?? /^(\w+):/.exec(m)?.[1];
  if (name && conditions.has(name)) return `${conditions.get(name)}(制約 ${name})`;
  if (name && /^CHECK/.test(m)) {
    const sql = q(db, 'SELECT sql FROM sqlite_master WHERE name = ?', table)[0]?.sql ?? '';
    const expr = new RegExp(`CONSTRAINT ${name} CHECK \\((.*)\\)`).exec(sql)?.[1];
    return `欄の値が決まりに合わない(制約 ${name}${expr ? `: ${expr.replace(/\)\s*(CONSTRAINT|,).*$/, '')}` : ''})`;
  }
  if ((x = /^UNIQUE constraint failed: (.*)$/.exec(m))) return `同じ値が 2 回ある(${x[1]})`;
  if (/^cannot store/.test(m)) return `型が違う(数の欄に字を書いていないか確かめる): ${m}`;
  return m;
}
export function insertRow(db, table, given) {
  const row = toColumns(db, table, given);
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO "${table}"(${keys.map((k) => `"${k}"`).join(', ')}) VALUES(${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => (typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k])));
}
