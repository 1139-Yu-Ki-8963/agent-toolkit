// このアプリのテストデータの作成と削除と、件数の数え方。サービス(lib/services/)の中で動く。4 つの DB の汎用の操作は lib/data.ts にある。秘密の値は conn で受け、返す値に入れない。
// 作るデータの名前は、すべて `E2E-<テストの ID>-` で始める。
import { randomBytes } from 'node:crypto';
import { deleteRows, listColumns, selectRows, type Db, type Value } from '../data.ts';

export type Conn = { /* 接続の値 */ };
export type <データの型> = { id: string; /* テストが使う値 */ };

/** テストの ID。工程と行の ID の短い語と、乱数の 6 桁の 16 進で作る。 */
export function newTestId(slug: string): string {
  return `${slug}-${randomBytes(3).toString('hex')}`;
}

/** <計画の「作るデータ」>を作る。info/準備情報.json の データ.kinds の 4 つの調べに従う。 */
export async function create<データ>(conn: Conn, id: string): Promise<<データの型>> { /* ... */ }

/** 画面の外の期待結果を確かめるために読む。 */
export async function read<データ>(conn: Conn, id: string) { /* ... */ }

/** create<データ>で作ったものと、テストの中でアプリが追加した行を、外部キーの子から親の順に消す。消した行の数を返す。 */
export async function remove<データ>(conn: Conn, id: string): Promise<Record<string, number>> { /* ... */ }

/** listTables が DB のカタログに送る問い合わせの文。info/準備情報.json の データ.counting.listQuery の字を、逃がしの字を追加せずにテンプレートの文字列でそのまま書く(準備の検査 5 の counts が、この字を探す)。 */
export const LIST_TABLES_QUERY = `<表の一覧を取る問い合わせの文>`;

/** アプリが書くすべての表(アプリが使う製品とライブラリが書く表を含む)の名前を、LIST_TABLES_QUERY で DB のカタログに問い合わせて返す。表の名前を書き並べない。 */
export async function listTables(conn: Conn): Promise<string[]> { /* ... */ }

/** 消し残しの確かめに使う、listTables が返した表ごとの件数(0 以上の整数)。 */
export async function countRows(conn: Conn, tables: string[]): Promise<Record<string, number>> { /* ... */ }

// ── ログインが書いた行の片づけ(removeLoginRows) ──

/** removeLoginRows が消す行の決まり。info/準備情報.json の データ.cleanupRows の表ごとに 1 行。naiveZone は、時差を持たない時刻の字(例: 2026-01-02 03:04:05)を読むときの時差。 */
export const LOGIN_ROWS: { table: string; userColumn: string; timeColumn: string; naiveZone: string }[] = [
  { table: '<表>', userColumn: '<ユーザー名の列>', timeColumn: '<行を作った時刻の列>', naiveZone: '<時差を持たない時刻の字の時差。例: Z か +09:00>' },
];

/**
 * 時刻の列の値を、1970 年からのミリ秒に直す。type は、listColumns が返す列の型。
 * 日時の型(名前に date か time を持つ型)の列は、DB が返す字(例: 2026-01-02 03:04:05、2026-01-02 03:04:05.678+00)を読む。
 * 文字の型(名前に char か text か clob か string を持つ型)の列は、アプリが書いた字(例: 2026-01-02T03:04:05.678Z)と、1970 年からの秒(10 桁)かミリ秒(13 桁)の字を読む。
 * ほかの型と、読めない形の字は、例外にする(消す行を決められないので、片づけを止めて知らせる)。
 */
export function timeOf(value: Value, type: string, naiveZone: string): number {
  const s = String(value ?? '').trim();
  // 列の型の名前が、日時の型かを見分けるため
  const isDate = /date|time/i.test(type);
  // 日時の型でない列のうち、型の名前が文字の型かを見分けるため
  const isText = !isDate && /char|text|clob|string/i.test(type);
  if (!isDate && !isText) throw new Error(`時刻の列の型「${type}」は、日時の型でも文字の型でもない。LOGIN_ROWS の timeColumn を確かめる`);
  // 文字の列の 13 桁の数字を、ミリ秒の時刻として読むため
  if (isText && /^\d{13}$/.test(s)) return Number(s);
  // 文字の列の 10 桁の数字を、秒の時刻とみなしてミリ秒にするため
  if (isText && /^\d{10}$/.test(s)) return Number(s) * 1000;
  // 時刻の文字を、日付、時刻、秒の小数、時差に分けるため
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?:[.,](\d+))?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i);
  if (!m) throw new Error(`時刻の列の値の形を読めない(列の型「${type}」)。LOGIN_ROWS の timeColumn と naiveZone を確かめる`);
  // 時差の +09 や +0900 の形を、+09:00 の形にそろえるため
  const zone = (m[4] ?? naiveZone).toUpperCase().replace(/^([+-]\d{2})$/, '$1:00').replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
  const t = Date.parse(`${m[1]}T${m[2]}${m[3] ? `.${m[3].slice(0, 3).padEnd(3, '0')}` : ''}${zone}`);
  if (Number.isNaN(t)) throw new Error(`時刻の列の値を読めない(列の型「${type}」、時差「${zone}」)`);
  return t;
}

/**
 * ログインの setup とテストのログインが書いた行(info/準備情報.json の データ.cleanupRows の条件の行)を消す。消した表ごとの行の数を返す。
 * 消す行は、LOGIN_ROWS の表ごとに、ユーザー名の頭が e2e- の行(テスト専用の利用者の行)と、ユーザー名が usernames のどれかで、時刻が startedAt より後の行。
 * 時刻の列の型を listColumns で見て、日時の型と文字の型のどちらの列でも、timeOf で比べる。行は、主キーの値で 1 行ずつ消す。
 * usernames は、lib/users.mjs の credentialsFromSecrets() の username の一覧(サービスが渡す)。db は、lib/data.ts の DB の操作に渡すのと同じ接続。
 */
export async function removeLoginRows(db: Db, startedAt: string, usernames: string[]): Promise<Record<string, number>> {
  const since = Date.parse(startedAt);
  const columns = listColumns(db);
  const removed: Record<string, number> = {};
  for (const r of LOGIN_ROWS) {
    const cols = columns[r.table];
    const time = cols?.find((c) => c.name === r.timeColumn);
    const keys = (cols ?? []).filter((c) => c.primaryKey).map((c) => c.name);
    if (!cols || !time || keys.length === 0) throw new Error(`表「${r.table}」か、その時刻の列「${r.timeColumn}」か主キーがない。LOGIN_ROWS を確かめる`);
    const rows = selectRows(db, r.table).filter((row) => {
      const user = String(row[r.userColumn] ?? '');
      return user.startsWith('e2e-') || (usernames.includes(user) && timeOf(row[r.timeColumn], time.type, r.naiveZone) > since);
    });
    const res = deleteRows(db, r.table, rows.map((row) => Object.fromEntries(keys.map((k) => [k, row[k]]))));
    if (res.failed.length > 0) throw new Error(`表「${r.table}」の ${res.failed.length} 行を消せない(${res.failed[0].reason})`);
    removed[r.table] = res.deleted.reduce((a, b) => a + b, 0);
  }
  return removed;
}

