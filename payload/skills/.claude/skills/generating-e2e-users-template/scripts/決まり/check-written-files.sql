-- 目的: step 5-1 で write-users-env.mjs が書いたファイルを、users.env を開かずに確かめる。users.env があるか、このスキルが書いたときの権限が 600 か(Windows では見ない)、行を追加した git の除外のファイルがあるか、git のリポジトリの中のときに e2e/secrets/ が git の除外に当たるかを見る
-- 引数: node ../共通/scripts/shared/書き出す.mjs 決まり/check-written-files.sql --形 書いた=../references/書いた結果.schema.json:2 --事実 inspect-target.mjs repo:="<アプリのリポジトリのパス>" 書いた="<一時フォルダのパス>/書いた結果.json"
-- 書くもの: なし
-- 終了コード: 0 は確かめに合う。1 は合わない。2 は呼び出しの誤りか、書いた結果.json を読めないか、形に合わない
-- 案内: {"名": ["書いた"], "読めない": "前の step がこのファイルを書いたかを確かめてから、もう一度依頼する。", "形": "前の step がこのファイルを書いたかを確かめてから、もう一度依頼する。"}
CREATE TABLE 要る入力(名前 TEXT, 理由 TEXT, 直し方 TEXT);
INSERT INTO 要る入力 VALUES ('repo', 'アプリのリポジトリのパスが渡されていない', 'repo:= と 書いた= の 2 つのパスを渡して、もう一度実行する。'), ('書いた', '書いた結果.json のパスが渡されていない', 'repo:= と 書いた= の 2 つのパスを渡して、もう一度実行する。');
CREATE VIEW 事 AS SELECT (SELECT 中身 FROM ファイル WHERE 名前 = '対象') AS t, (SELECT 中身 FROM ファイル WHERE 名前 = '書いた') AS w;
CREATE VIEW 外れ AS
  SELECT 1 AS o, (t ->> '$.usersEnv') || ' がない' AS 文 FROM 事 WHERE NOT (t ->> '$.usersEnvExists')
  UNION ALL SELECT 2, (t ->> '$.usersEnv') || ' の権限が 600 でなく ' || (t ->> '$.mode') FROM 事 WHERE (t ->> '$.usersEnvExists') AND (w ->> '$.written') AND (t ->> '$.platform') <> 'win32' AND (t ->> '$.mode') <> '600'
  UNION ALL SELECT 3, ifnull(w ->> '$.excludeFile', 'null') || ' がない' FROM 事 WHERE (w ->> '$.excludeAdded') AND NOT ifnull(在るか(w ->> '$.excludeFile'), 0)
  UNION ALL SELECT 4, 'e2e/secrets/ が git の除外に当たらない' FROM 事 WHERE (t ->> '$.inGit') AND NOT (t ->> '$.ignored');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '書いたファイル', '書いたファイルが確かめに合わない(' || (SELECT group_concat(文, '、') FROM (SELECT 文 FROM 外れ ORDER BY o)) || ')', '理由が指すファイルと git の設定(.gitignore の否定の行など)を確かめてから、もう一度依頼する。', 1 WHERE EXISTS (SELECT 1 FROM 外れ);
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('書いたファイル: 確かめに合う');
