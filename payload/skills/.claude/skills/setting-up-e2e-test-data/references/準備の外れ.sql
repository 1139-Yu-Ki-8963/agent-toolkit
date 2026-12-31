-- 準備の JSON の、形の外れと行をまたぐ外れを、この順に「問題」に並べる。test-data.mjs が judgeSync で読む。入力は 中身(確かめる値)と 形(形のファイルの絶対の道)
-- 場所が NULL の行は形の外れで、理由が外れの文の全体。終了 2 は、形のファイルを読めないか Ajv がないとき
-- 先に: 準備の3つのJSON.sql
INSERT INTO 要る入力 VALUES ('形');
CREATE TABLE 形の結果 AS SELECT 形の外れ((SELECT 値 FROM 値 WHERE 名前 = '形'), NULL, 中身) AS j FROM ファイル WHERE 名前 = '中身';
DROP VIEW 問題;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT NULL, e.value, '値を直す', CASE WHEN r.j ->> '$.code' = 2 THEN 2 ELSE 1 END FROM 形の結果 r, json_each(r.j, '$.lines') e
  UNION ALL SELECT 場所, 理由, '値を直す', 1 FROM 外れ;
