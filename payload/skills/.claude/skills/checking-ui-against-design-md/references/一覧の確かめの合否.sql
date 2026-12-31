-- 一覧の JSON の確かめの合否(形は呼ぶ側が ../共通/references/指摘の一覧.schema.json で確かめる)。テストが、書いた一覧を確かめるために読む
-- 先に: 一覧の確かめ.sql
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', 理由, '', 1 FROM (
  SELECT -1 AS 群, 0 AS k, 'DESIGN.md ' || 設計 || ' を読めない。直し方: パスを確かめる' AS 理由 FROM 確路 WHERE 全文(設計) IS NULL
  UNION ALL SELECT 群, k, 行 FROM 外 WHERE (SELECT 全文(設計) FROM 確路) IS NOT NULL) ORDER BY 群, k;
