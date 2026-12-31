-- 決めた結果の login(ログインの手段)の合否。入力: 結果=<ログインの手段.json>。形は ログインの手段.schema.json で先に確かめる。step 4-16 と、test-env.mjs measure-login が使う
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('結果', '呼び出しの誤り: 引数が足りない', '結果=<ログインの手段.json> を付けて実行し直す');
CREATE TABLE r AS SELECT 中身 AS j, 中身 ->> '利用者' AS 人, 中身 ->> '名前' AS 名, 中身 ->> '利用者' = '一時の利用者' AS 一時 FROM ファイル WHERE 名前 = '結果';
-- コマンドが別の名前の利用者を作ると、消し残るので、環境変数で受けていることを確かめる。コマンドがスクリプトのファイルのときは、その中で受けてよい
CREATE TABLE 要る変数(o INTEGER, 欄 TEXT, 変数 TEXT);
INSERT INTO 要る変数 VALUES (1, '追加するコマンド', 'E2E_TEMP_ID'), (1, '追加するコマンド', 'E2E_TEMP_PASSWORD'), (2, '消すコマンド', 'E2E_TEMP_ID');
CREATE TABLE 令 AS SELECT o, 欄, group_concat(変数, ' と ' ORDER BY v.rowid) AS 変数, json_array_length(j, '$."' || 欄 || '"') > 0 AS ある, 人, 一時,
  EXISTS (SELECT 1 FROM json_each(j, '$."' || 欄 || '"') WHERE value REGEXP '-(?:c|e)$') AS 直書き, sum(NOT EXISTS (SELECT 1 FROM json_each(j, '$."' || 欄 || '"') WHERE instr(value, 変数) > 0)) AS 足りない FROM r, 要る変数 v GROUP BY o;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 1 FROM (
  SELECT 0 AS o, e.id AS i, '/' || 欄の道(e.key) AS 場所, '値が「決まらない」で、決めていない' AS 理由, 'アプリのログインのコードと文書を追加で調べて決める' AS 直し方 FROM r, json_each(j) e WHERE e.type = 'text' AND e.value = '決まらない'
  UNION ALL SELECT 1, 0, '/名前', '利用者が「' || 人 || '」なのに、名前が「' || 名 || '」', '一時の利用者のときは「なし」、既にある利用者のときは secrets/users.env の利用者の <名前> にする' FROM r WHERE 一時 <> (名 = 'なし')
  UNION ALL SELECT 2, o, '/' || 欄, '利用者が「' || 人 || '」なのに、コマンドが' || iif(ある, 'ある', 'ない'), '一時の利用者のときだけ、コマンドと引数を書く' FROM 令 WHERE 一時 <> ある
  UNION ALL SELECT 2, o, '/' || 欄, 'コマンドの中に、環境変数 ' || 変数 || ' がない', '利用者の値を、環境変数で受ける形にする' FROM 令 WHERE 一時 AND ある AND 直書き AND 足りない) ORDER BY o, i;
