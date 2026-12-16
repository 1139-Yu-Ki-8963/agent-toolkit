// 起動済みのテスト専用の環境を使う。このサービスは、環境を起動も停止もせず、応答を確かめ、件数を数え、関数を yield する。
import { defineService } from 'e2e';
import { countRows, listTables, LIST_TABLES_QUERY, removeLoginRows, type Conn } from './app-data.ts';
import { countWhere, deleteRows, insertRows, listColumns, maxOf, selectRows, updateRows, type Db, type Row, type Where } from '../data.ts';
import { addedRoles, addUser, credentialsFromSecrets, removeUsers } from '../users.mjs';

export const <サービスの名前> = defineService({
  startupTimeout: 60_000,
  shutdownTimeout: 60_000,
  async *start({ signal }) {
    // 1. info/準備情報.json の 環境.shape.runningUrl に応答があるかを確かめる。応答がなければ、環境を立てずに止まる。
    const res = await fetch('<起動済みのときの応答を確かめる URL>', { signal }).catch(() => undefined);
    if (!res?.ok) throw new Error('起動済みのテスト専用の環境が応答しない。環境を起動する人に、起動を頼む');
    // 2. 接続の値と db を、info/準備情報.json の データ.db から作る。ファイルに書かない。
    const conn: Conn = { /* 接続の値 */ };
    const db: Db = { kind: '<sqlite、postgres、mysql、sqlserver のどれか>', /* sqlite は file、postgres は psql、mysql は mysql、sqlserver は sqlcmd の、DB に入るコマンドの配列 */ };
    // 3. 立てて止める形のサービスの 4. と同じく、テスト専用の利用者を役割ごとに addUser で追加する(すでにあるときは、パスワードを入れ直す。db を渡す)。
    for (const role of addedRoles) await addUser(role, db);
    // 4. 立てて止める形のサービスの 5. と同じく、startedAt、tables、listQuery、before を work/logs/counts.json に書く。
    const startedAt = new Date().toISOString();
    const tables = await listTables(conn);
    const before = await countRows(conn, tables);
    /* work/logs/counts.json に { startedAt, tables, listQuery: LIST_TABLES_QUERY, before } を書く */
    yield {
      countRows: () => countRows(conn, tables),
      insertRows: (table: string, rows: Row[]) => insertRows(db, table, rows),
      selectRows: (table: string, where?: Where) => selectRows(db, table, where),
      countWhere: (table: string, where?: Where) => countWhere(db, table, where),
      listColumns: () => listColumns(db),
      maxOf: (table: string, column: string) => maxOf(db, table, column),
      updateRows: (table: string, changes: { where: Where; values: Row }[]) => updateRows(db, table, changes),
      deleteRows: (table: string, wheres: Where[]) => deleteRows(db, table, wheres),
    };
    // 5. 立てて止める形のサービスの 6. と同じく、removeLoginRows で消し、after と removed を work/logs/counts.json に書く。
    const removed = await removeLoginRows(db, startedAt, Object.values(credentialsFromSecrets()).map((u) => u.username));
    /* work/logs/counts.json に { startedAt, tables, listQuery: LIST_TABLES_QUERY, before, after: await countRows(conn, tables), removed } を書く */
    // 6. 立てて止める形のサービスの 7. と同じく、after を書いたあとに、テスト専用の利用者を removeUsers で消す(db を渡す)。環境は止めず、テスト用の DB も消さない。
    await removeUsers(db);
  },
});
