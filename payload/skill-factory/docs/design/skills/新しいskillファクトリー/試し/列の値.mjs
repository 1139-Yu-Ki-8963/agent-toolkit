// 目的: 登録データの語を DB の値にして 1 行を入れ、SQLite が断った理由に、何がないか、どの値が合わないかを付ける
// 引数: なし(部品として読み込む)。 読むもの: DB の表の作り。 書くもの: 渡された DB。 終了コード: なし

// 真偽の列と、登録データで使う語(先が 1、後が 0)。真偽の列の変換は、ここの 1 か所
export const BOOL_COLUMNS = { 'skill_input.required': ['必須', '任意'], 'skill_output.zero_ok': ['はい', 'いいえ'], 'output_write.overwrite': ['聞く', '聞かない'], 'test_scenario.do_run': ['流す', '流さない'], 'goal.separate': ['はい', 'いいえ'], 'goal_step.prep': ['はい', 'いいえ'], 'goal_step.part': ['はい', 'いいえ'] };
const all = (db, sql, ...p) => db.prepare(sql).all(...p);
export function toColumns(db, table, obj) {
  const types = new Map(all(db, `PRAGMA table_info("${table}")`).map((c) => [c.name, c.type]));
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => { const words = BOOL_COLUMNS[`${table}.${k}`]; return [k, words && types.get(k) === 'INTEGER' && words.includes(v) ? (v === words[0] ? 1 : 0) : v]; }));
}
function explain(db, table, row, e) {
  if (/^FOREIGN KEY/.test(e.message)) {
    for (const [, cols] of Map.groupBy(all(db, `PRAGMA foreign_key_list("${table}")`), (r) => r.id)) {
      const vals = cols.map((c) => row[c.from]); if (vals.some((v) => v == null)) continue;
      const parent = cols[0].table; const where = cols.map((c) => `"${c.to}" = ?`).join(' AND ');
      if (!db.prepare(`SELECT 1 FROM "${parent}" WHERE ${where}`).get(...vals)) return `「${vals.at(-1)}」が、前に書いた欄の値(表 ${parent})にない。指す先の名前を書いた欄と、同じ字にする`;
    }
  }
  const c = /^CHECK constraint failed: ([\s\S]*)$/.exec(e.message);
  if (c) return `値が、決まりに合わない(決まり: ${c[1]})。入れた値: ${Object.entries(row).filter(([k]) => c[1].includes(k)).map(([k, v]) => `${k}=「${String(v).slice(0, 60)}」`).join('、')}`;
  return e.message;
}
export function insert(db, table, row) {
  const obj = toColumns(db, table, row); const keys = Object.keys(obj);
  try { db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`).run(...keys.map((k) => obj[k] ?? null)); }
  catch (e) { const why = explain(db, table, obj, e); throw why === e.message ? e : new Error(why); }
}

// DB の英語の理由を、日本語にする
export function japanese(message) {
  let m;
  if ((m = /^CHECK constraint failed: ([\s\S]*)$/.exec(message))) return `値が、決まりに合わない(決まり: ${m[1]})`;
  if ((m = /^NOT NULL constraint failed: (.*)$/.exec(message))) return `必須の欄がない(${m[1].split('.').pop()})`;
  if ((m = /^UNIQUE constraint failed: (.*)$/.exec(message))) return `同じ値が 2 回ある(${m[1]})`;
  if (/^FOREIGN KEY constraint failed/.test(message)) return '指す先の行がない';
  if ((m = /^cannot store (\w+) value in (\w+) column (.*)$/.exec(message))) return `型が違う(${m[3]})`;
  if ((m = /has no column named (.*)$/.exec(message))) return `決まっていない欄がある(${m[1]})`;
  return message;
}
