// このアプリのテストデータの作成と削除と、件数の数え方。サービス(lib/services/)の中で動く。4 つの DB の汎用の操作は lib/data.ts にある。秘密の値は conn で受け、返す値に入れない。
// 作るデータの名前は、すべて `E2E-<テストの ID>-` で始める。
import { randomBytes } from 'node:crypto';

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

/** create<データ>で作ったものと、テストの中でアプリが足した行を、外部キーの子から親の順に消す。消した行の数を返す。 */
export async function remove<データ>(conn: Conn, id: string): Promise<Record<string, number>> { /* ... */ }

/** listTables が DB のカタログに送る問い合わせの文。info/準備情報.json の データ.counting.listQuery の字を、逃がしの字を足さずにテンプレートの文字列でそのまま書く(準備の検査 5 の counts が、この字を探す)。 */
export const LIST_TABLES_QUERY = `<表の一覧を取る問い合わせの文>`;

/** アプリが書くすべての表(アプリが使う製品とライブラリが書く表を含む)の名前を、LIST_TABLES_QUERY で DB のカタログに問い合わせて返す。表の名前を書き並べない。 */
export async function listTables(conn: Conn): Promise<string[]> { /* ... */ }

/** 消し残しの確かめに使う、listTables が返した表ごとの件数(0 以上の整数)。 */
export async function countRows(conn: Conn, tables: string[]): Promise<Record<string, number>> { /* ... */ }

/** ログインの setup とテストのログインが書いた行(info/準備情報.json の データ.cleanupRows の条件の行)を消す。消した表ごとの行の数を返す。 */
export async function removeLoginRows(conn: Conn): Promise<Record<string, number>> { /* ... */ }

