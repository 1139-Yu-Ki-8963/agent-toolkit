-- 使い方: node 確かめる.mjs 同じ中身.sql 下書き:=<書く中身のパス> 書いた:=<書いた先のパス> [下書きがないなら合格:=はい] [直し方:=<文>]
-- check-published.mjs と check-written-setting.mjs の置き換え。書いた先のファイルが、書く中身と同じ字かを確かめる
CREATE TABLE 対 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '下書き') AS a, (SELECT 値 FROM 値 WHERE 名前 = '書いた') AS b,
  ifnull((SELECT 値 FROM 値 WHERE 名前 = '直し方'), '同じファイルに書くほかの処理がないかと、ファイルを読めるかを確かめてから、もう一度実行する') AS 直し方;
CREATE TABLE 読む AS SELECT a, b, 直し方, 全文(a) AS x, 全文(b) AS y FROM 対
  WHERE NOT (EXISTS (SELECT 1 FROM 値 WHERE 名前 = '下書きがないなら合格' AND 値 = 'はい') AND NOT 在るか(a));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT a, a || ' を読めない', 直し方, 1 FROM 読む WHERE x IS NULL
  UNION ALL SELECT b, b || ' を読めない', 直し方, 1 FROM 読む WHERE x IS NOT NULL AND y IS NULL
  UNION ALL SELECT b, b || ' の中身が、書く中身と違う', 直し方, 1 FROM 読む WHERE x <> y;
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('下書き'), ('書いた');
