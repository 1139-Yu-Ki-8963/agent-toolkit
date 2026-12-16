// テスト用の環境の <何か> を立てて止める。接続の秘密の値は、このファイルの中だけで使う。
// テストに yield するのは、関数と、公開の値(秘密を持たない URL と、ブラウザに配る前提の値)だけにする(yield した値は、すべてのテストに写される)。
import { copyFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { defineService } from 'e2e';
import { countRows, create<データ>, listTables, LIST_TABLES_QUERY, read<データ>, remove<データ>, removeLoginRows, type Conn } from './app-data.ts';
import { countWhere, deleteRows, insertRows, listColumns, maxOf, selectRows, updateRows, type Db, type Row, type Where } from '../data.ts';
import { addedRoles, addUser, credentialsFromSecrets, removeUsers } from '../users.mjs';

export const <サービスの名前> = defineService({
  startupTimeout: 240_000,
  shutdownTimeout: 120_000,
  async *start({ signal }) {
    // 1. 使うポートが、起動の前から応答していないことを確かめる。応答していれば、ほかのプロセスなので止まる。
    //    確かめは 2 秒で時間切れにし、時間切れとほかの誤りは空きと見なさずに止まる(接続の拒否 ECONNREFUSED だけを空きとする)。
    // 2. info/準備情報.json の 環境.facts(テスト用の環境の分け方)のコマンドで、テスト用の環境を立てる。signal を渡す。
    // 3. 接続の値(URL、鍵)を、コマンドの出力か、この起動で決めた値から得る。ファイルに書かない。
    const conn: Conn = { /* 接続の値 */ };
    // 汎用の DB の操作に渡す db。info/準備情報.json の データ.db.kind と データ.db.command から作り、yield しない。
    const db: Db = { kind: '<sqlite、postgres、mysql、sqlserver のどれか>', /* sqlite は file、postgres は psql、mysql は mysql、sqlserver は sqlcmd の、DB に入るコマンドの配列 */ };
    // 4. テスト専用の利用者(secrets/generated.env の利用者)を、役割ごとに lib/users.mjs の addUser で追加する(すでにあるときは、パスワードを入れ直す)。
    //    追加の仕方は、info/準備情報.json の アカウント.addMethod が「サービスが起動のときに」「e2e の seed で追加する」のどちらかで始まるときだけ、ここで呼ぶ。
    //    secrets/users.env の利用者(既にある利用者。テストケースの md が字のまま書いたパスワードの持ち主を含む)は、作らず、パスワードを入れ直さない
    //    (テスト用の環境にないときに、アプリの seed のファイルを中身を読まずにそのまま流して追加することは除く)。
    //    before を数える前に追加し、before と after に同じ利用者が入るようにする。
    //    アプリの管理の API か登録の API(API のサーバーが要る手段)で追加するときは、このサービスでは追加せず、件数を数える 5. から 7. も、
    //    この章の「件数を数えるサービスを最後に立てる形」のサービスに移す(DB のサービスは API のサーバーより先に立つので、ここでは API を呼べない)。
    //    addUser には、lib/data.ts の DB の操作に渡すのと同じ接続 db を渡す。
    for (const role of addedRoles) await addUser(role, db);
    // 5. 起動の時刻を startedAt に、listTables で DB のカタログから取った表の一覧を tables に、listTables が送った問い合わせの文を listQuery に、
    //    ログインの前の件数を countRows で数えて before に、work/logs/counts.json に書く(1 回だけ。秘密を含む行を除く)。
    const startedAt = new Date().toISOString();
    const tables = await listTables(conn);
    const before = await countRows(conn, tables);
    /* work/logs/counts.json に { startedAt, tables, listQuery: LIST_TABLES_QUERY, before } を書く */
    yield {
      url: '<アプリが使う、秘密を持たない URL>',
      '<公開の値の名前>': '<公開の値>',
      create<データ>: (id: string) => create<データ>(conn, id),
      read<データ>: (id: string) => read<データ>(conn, id),
      remove<データ>: (id: string) => remove<データ>(conn, id),
      countRows: () => countRows(conn, tables),
      // 汎用の DB の操作。db はこのファイルの中に置き、関数だけを yield する(lib/準備の確かめ.e2e.ts が呼ぶ)。
      insertRows: (table: string, rows: Row[]) => insertRows(db, table, rows),
      selectRows: (table: string, where?: Where) => selectRows(db, table, where),
      countWhere: (table: string, where?: Where) => countWhere(db, table, where),
      listColumns: () => listColumns(db),
      maxOf: (table: string, column: string) => maxOf(db, table, column),
      updateRows: (table: string, changes: { where: Where; values: Row }[]) => updateRows(db, table, changes),
      deleteRows: (table: string, wheres: Where[]) => deleteRows(db, table, wheres),
    };
    // 6. ログインの setup とテストのログインが書いた行(info/準備情報.json の データ.cleanupRows の条件の行)を removeLoginRows で消し、消した表ごとの行の数を removed に、
    //    あとの件数を countRows で数えて after に、work/logs/counts.json に書く。
    const removed = await removeLoginRows(db, startedAt, Object.values(credentialsFromSecrets()).map((u) => u.username));
    /* work/logs/counts.json に { startedAt, tables, listQuery: LIST_TABLES_QUERY, before, after: await countRows(conn, tables), removed } を書く */
    // 7. after を書いたあとに、4. で追加したテスト専用の利用者(secrets/generated.env の利用者)と、その利用者に紐づく行を removeUsers で消す(4. と同じ db を渡す)。
    await removeUsers(db);
    // 8. このサービスが立てたものだけを止め、テスト用の DB を消す。
    //    コンテナの DB は、ボリュームごと消して止める(例: docker compose -p <アプリ>-e2e down -v)。
    //    ファイルの DB は、元のファイルを消す前に、表の写し work/logs/counts-db.sqlite を作り、写しの全部の表の行を消してから、元のファイルを消す(準備の検査 5 の counts が、写しから表の一覧を読む)。
    const testDbFile = '<テスト用の DB のファイル。info/準備情報.json の データ.db.command の値>';
    copyFileSync(testDbFile, 'work/logs/counts-db.sqlite');
    const copy = new DatabaseSync('work/logs/counts-db.sqlite', { enableForeignKeyConstraints: false });
    for (const t of tables) copy.exec(`DELETE FROM "${t.replaceAll('"', '""')}"`);
    // 消した行の中身(パスワードのハッシュとテストデータ)が、ファイルの空きの領域に残らないように、VACUUM でファイルを作り直す。
    copy.exec('VACUUM');
    copy.close();
    for (const f of [testDbFile, `${testDbFile}-wal`, `${testDbFile}-shm`]) rmSync(f, { force: true });
  },
});
