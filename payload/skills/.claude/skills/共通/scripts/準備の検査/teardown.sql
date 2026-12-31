-- teardown <準備情報.json>: lib/users.mjs が addUser と removeUsers を書き出し、lib/services/ のコードが、終わりの件数(after)を書いたあとで removeUsers を呼ぶ。
-- 2 つの関数は、lib/data.ts の DB の操作と同じ接続を引数で受け、サービスは、その接続を渡して呼ぶ(addUser(<役割>, db)、removeUsers(db))。
-- 環境.shape.shape が「実行のたびに立てて止める」のときは、テスト用の DB を消す。sqlite は、DB のファイル(データ.db.command)が残っていず、表の写し(データ.counting.dbFile)を持つ。ほかの DB は、ボリュームごと消すコマンドを持つ
-- 先に: 前.sql
-- 先に: teardownのコード.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'teardown' AS 名, 'lib/users.mjs の addUser と removeUsers の引数と、lib/services/ の呼び出しの順を、リファレンス「準備のファイルの書き方」に合わせて直す' AS 直し方;
CREATE TABLE 材 AS SELECT p, 読み解く(全文(p)) AS 情, (SELECT 中身 FROM ファイル WHERE 名前 = 'コード') AS j FROM (SELECT nullif((SELECT v FROM 引数 WHERE i = 0), '') AS p);
INSERT INTO 誤り SELECT o, 文 || '。直し方: ' || CASE o WHEN 1 THEN 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)' ELSE '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す' END, 2 FROM (
  SELECT 0 AS o, 'teardown <準備情報.json>' AS 文 FROM 材 WHERE p IS NULL
  UNION ALL SELECT 1, '読めない: ' || p FROM 材 WHERE p IS NOT NULL AND 全文(p) IS NULL
  UNION ALL SELECT 2, p || ': JSON でない' FROM 材 WHERE 全文(p) IS NOT NULL AND 情 IS NULL);
INSERT INTO 外れ SELECT 'lib/users.mjs: ' || CASE WHEN NOT 出す THEN '追加した利用者を' || iif(名 = 'addUser', '追加する', '消す') || '関数 ' || 名 || ' を export しない' ELSE 名 || ' が、DB の接続を受ける引数を持たない(lib/data.ts の DB の操作と同じ接続を受ける)' END
  FROM (SELECT x.key AS i, x.value AS 名, s, s REGEXP '\bexport\s+(?:const|let|var|(?:async\s+)?function\*?)\s+' || x.value || '\b|\bexport\s*\{[^}]*\b' || x.value || '\b[^}]*\}' AS 出す FROM (SELECT j ->> '$."利用者"' AS s FROM 材), json_each('["addUser","removeUsers"]') x)
  WHERE NOT 出す OR NOT s REGEXP '\bfunction\s+' || 名 || '\s*\(\s*[A-Za-z_$]|\b' || 名 || '\s*=\s*(?:async\s*)?\(\s*[A-Za-z_$]' ORDER BY i;
CREATE TABLE 台 AS SELECT x.key AS i, x.value ->> '$."道"' AS 道, x.value ->> '$."字"' AS s, (x.value ->> '$."字"') REGEXP 'removeUsers\s*\(' AS 呼ぶ FROM 材, json_each(j, '$."サービス"') x;
INSERT INTO 外れ SELECT 'lib/services/: removeUsers を呼ぶサービスがない(止まるときに、追加した利用者を消す)' WHERE NOT EXISTS (SELECT 1 FROM 台 WHERE 呼ぶ);
INSERT INTO 外れ SELECT 道 || ': ' || x.value || ' を、DB の接続を渡さずに呼んでいる(' || iif(x.value = 'addUser', 'addUser(<役割>, db)', 'removeUsers(db)') || ' の形で呼ぶ)' FROM 台, json_each(全部の語('\b(addUser|removeUsers)\s*\(\s*\)', s)) x ORDER BY i, x.key;
-- 最後の「removeUsers(」のあとに after がある
INSERT INTO 外れ SELECT 道 || ': removeUsers を、終わりの件数(after)を書く前に呼んでいる(件数の確かめの前と後がずれる)' FROM 台 WHERE 呼ぶ AND s REGEXP 'after(?![\s\S]*removeUsers\()' ORDER BY i;
CREATE TABLE 庫 AS SELECT p, 情 ->> '$.categories."データ".db.kind.value' AS 種, 刈る(ifnull(情 ->> '$.categories."データ".db.command.value', '')) AS 本, 刈る(ifnull(情 ->> '$.categories."データ".counting.dbFile.value', '')) AS 写
  FROM 材 WHERE 情 ->> '$.categories."環境".shape.shape.value' = '実行のたびに立てて止める';
INSERT INTO 外れ SELECT 本 || ': テスト用の DB のファイルが、止めたあとに残っている(サービスは、表の写しを作ってから消す)' FROM 庫 WHERE 種 = 'sqlite' AND 本 <> '' AND 在るか(本);
INSERT INTO 外れ SELECT p || ': データ.counting.dbFile が、表の写し(例: work/logs/counts-db.sqlite)を指していない' FROM 庫 WHERE 種 = 'sqlite' AND 写 IN ('', 'なし', 本);
INSERT INTO 外れ SELECT 'lib/services/: 止めるときに、テスト用の DB をボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)がない' FROM 庫 WHERE 種 IS NOT 'sqlite'
  AND NOT ifnull((SELECT group_concat(s, char(10) ORDER BY i) FROM 台), '') REGEXP '\bdown\b[\s\S]{0,80}?([''"\s]-v\b|--volumes)|volume[''"]?\s*,\s*[''"]rm\b|volume rm\b|\bsupabase\b[\s\S]{0,40}?\bstop\b[\s\S]{0,80}?--no-backup\b';
