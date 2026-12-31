-- common.mjs の readJson と readText が、読めないか JSON でないときに渡す事実から、止まる理由、次にすること、終了コードを決める。読めないは 2、JSON として読めないは 1
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE TABLE 事 AS SELECT 中身 ->> '$."何"' AS 何, 中身 ->> '$."道"' AS 道, 中身 ->> '$."読めない"' AS 読めない, 中身 ->> '$."JSONの誤り"' AS JSONの誤り FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '', 何 || ' ' || 道 || ' を読めない(' || 読めない || ')', 'パスを確かめる', 2 FROM 事 WHERE 読めない IS NOT NULL
  UNION ALL SELECT '', 何 || ' ' || 道 || ' が JSON として読めない(' || JSONの誤り || ')', 'JSON の書き方を直す', 1 FROM 事 WHERE JSONの誤り IS NOT NULL;
