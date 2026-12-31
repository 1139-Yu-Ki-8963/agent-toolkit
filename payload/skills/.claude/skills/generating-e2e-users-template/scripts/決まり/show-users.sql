-- 目的: step 4-1 で見せる、書く先の調べと、書く利用者の一覧の表示を出す
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/show-users.sql --形 書く先=../references/書く先.schema.json:2 --形 利用者=../references/利用者の一覧.schema.json:2 --形 一覧=../references/読むファイルの一覧.schema.json:2 書く先="<一時フォルダのパス>/書く先.json" 利用者="<一時フォルダのパス>/利用者の一覧.json" 一覧="<一時フォルダのパス>/読むファイルの一覧.json"
-- 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、JSON を読めないか、形に合わない
-- 案内: {"読めない": "前の step がこのファイルを書いたかを確かめてから、もう一度依頼する。", "形": "前の step がこのファイルを書いたかを確かめてから、もう一度依頼する。"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 SELECT value, '利用者の一覧の表示の引数が足りない', '書く先=、利用者=、一覧= の 3 つを渡して、もう一度実行する。' FROM json_each('["書く先","利用者","一覧"]');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '利用者の一覧の表示の引数の形が違う(' || 値 || ')', '書く先=、利用者=、一覧= の 3 つを渡して、もう一度実行する。', 2 FROM 値 WHERE 名前 = '余り';
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '書く先') AS t, (SELECT 中身 FROM ファイル WHERE 名前 = '利用者') AS l, (SELECT 中身 FROM ファイル WHERE 名前 = '一覧') AS r;
CREATE VIEW 人 AS SELECT key AS i, value AS v, value ->> '$.evidence.path' AS 根, value ->> '$.evidence.line' AS 根行, value ->> '$.password.path' AS 鍵, value ->> '$.password.line' AS 鍵行,
  (SELECT count(DISTINCT value ->> '$.evidence.path') FROM 元, json_each(l, '$.users')) AS 根数, (SELECT count(DISTINCT value ->> '$.password.path') FROM 元, json_each(l, '$.users')) AS 鍵数 FROM 元, json_each(l, '$.users');
CREATE VIEW 出る(大, 小, 文) AS
  SELECT 1, 0, '書く先: ' || (t ->> 'usersEnv') FROM 元
  UNION ALL SELECT 2, 0, '- e2e のフォルダ: ' || iif(t ->> 'e2eExists', 'ある', 'ない(作る)') FROM 元
  UNION ALL SELECT 3, 0, '- users.env: ' || iif(t ->> 'usersEnvExists', 'ある(開かず、書かない。追加する行をチャットに出す)', 'ない(書く)') FROM 元
  UNION ALL SELECT 4, 0, '- git: ' || iif(t ->> 'inGit', 'リポジトリの中', 'リポジトリの外(git の除外の行を追加しない)') FROM 元
  UNION ALL SELECT 5, 0, '- git の除外の e2e/secrets/: ' || iif(t ->> 'ignored', 'ある', 'ない(' || ifnull(t ->> 'excludeFile', 'null') || ' に ' || ifnull(t ->> 'excludeLine', 'null') || ' の 1 行を追加する)') FROM 元 WHERE t ->> 'inGit'
  UNION ALL SELECT 6, 0, '読むファイル: ' || json_array_length(r, '$.files') || ' 件(選ばなかったファイル: ' || json_array_length(r, '$.notSelected') || ' 件。上限の 30 件か 300 KB を超えたので、アカウントの行らしさの点数の低いファイルか、大きさの上限に収まらないファイルを読んでいない)' FROM 元 WHERE json_array_length(r, '$.notSelected') > 0
  UNION ALL SELECT 7, 0, '宣言したファイル: ' || (l ->> '$.declared.path') || ':' || (l ->> '$.declared.line') || iif(空か(l ->> '$.declared.quote') OR instr(l ->> '$.declared.quote', '<パスワードの字>'), '', '「' || (l ->> '$.declared.quote') || '」') FROM 元 WHERE json_type(l, '$.declared') = 'object'
  UNION ALL SELECT 8, 0, char(10) || '書く利用者: ' || json_array_length(l, '$.users') || ' 人' FROM 元
  UNION ALL SELECT DISTINCT 9, 0, '根拠のファイル: ' || 根 FROM 人 WHERE 根数 = 1
  UNION ALL SELECT DISTINCT 10, 0, 'パスワードのファイル: ' || 鍵 FROM 人 WHERE 鍵数 = 1 AND 鍵 IS NOT NULL
  UNION ALL SELECT 11, 0, char(10) || '| 名前 | ID | 呼び名 | 根拠の行 | パスワードを見る行 |' || char(10) || '|---|---|---|---|---|'
  UNION ALL SELECT 12, i, '| ' || (v ->> 'name') || ' | ' || (v ->> 'id') || ' | ' || (v ->> 'role') || ' | ' || iif(根数 = 1, '', 根 || ':') || 根行 || ' | ' || ifnull(iif(鍵数 = 1, '', 鍵 || ':') || 鍵行, 'リポジトリにない') || ' |' FROM 人
  UNION ALL SELECT 13, 0, char(10) || '**宣言したファイルの外の行(書かない)**' FROM 元 WHERE json_array_length(l, '$.outside') > 0
  UNION ALL SELECT 14, key, '- ' || (value ->> 'id') || ': ' || (value ->> '$.evidence.path') || ':' || (value ->> '$.evidence.line') FROM 元, json_each(l, '$.outside');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', (SELECT json_group_array(文 ORDER BY 大, 小) FROM 出る);
