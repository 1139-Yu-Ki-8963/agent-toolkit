-- step 8-5: 最終の置き場に書いた一覧のファイル(json と html)があることを確かめる。入力: 入力=<一時フォルダ>/確定した入力.json
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('入力');
CREATE VIEW 書く先 AS SELECT
  CASE WHEN 中身->>'調べ直しか' = '調べ直し' THEN 中身->>'書く先のフォルダ' ELSE 中身->>'結果のフォルダ' END AS フォルダ,
  CASE WHEN 中身->>'調べ直しか' = '調べ直し' THEN '調べ直しの結果' ELSE '指摘の一覧' END AS 元
  FROM ファイル WHERE 名前 = '入力';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT パス, '検査「書く先のファイルがある」に合わない(ファイルがない)',
    '指摘のファイルのパスと検査の名前を、スキルを直す人に伝え、スキルを直してから、もう一度実行する。', 1
  FROM (SELECT つなぐ(フォルダ, 元 || '.json') AS パス FROM 書く先 UNION ALL SELECT つなぐ(フォルダ, 元 || '.html') FROM 書く先)
  WHERE NOT 在るか(パス);
