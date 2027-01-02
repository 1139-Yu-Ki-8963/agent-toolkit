// 目的: DB の接続を、中身を変えずに速くする。(1) 同じ SQL の文は、1 回だけ準備して使い回す(トリガーの多い表の文は、準備のたびに、トリガーの全部を訳し直すため)。(2) 読んだページを、メモリに多く残す。
// 引数: なし(部品)。読むもの: なし。書くもの: なし(渡された接続の設定だけを変える)
// 使い回す文は、run、all、get だけで使う(1 回の呼び出しで終わるので、同じ文を、入れ子で動かしても、混ざらない)。iterate を使う所は、ここを通さない。表の形が変わったときは、SQLite が、文を準備し直す
const MAX = 2000; // 覚えておく文の数。超えたら、古い文から忘れる
export function fast(db) {
  db.exec('PRAGMA cache_size = -262144; PRAGMA temp_store = MEMORY'); const kept = new Map(); const prepare = db.prepare.bind(db);
  db.prepare = (sql, ...more) => { if (more.length) return prepare(sql, ...more); let s = kept.get(sql); if (!s) { s = prepare(sql); kept.set(sql, s); if (kept.size > MAX) kept.delete(kept.keys().next().value); } return s; };
  return db;
}
