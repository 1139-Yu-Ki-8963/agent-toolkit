-- package.json の scripts に、要る名前があるかを見る。出力: pkgBad(JSON として読めない)、pkgMissing(ない最初の名前)
CREATE VIEW 元 AS SELECT (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'text') AS t;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'pkgBad', CASE WHEN coalesce(json_valid(t), 0) THEN 'false' ELSE 'true' END FROM 元
  UNION ALL SELECT 'pkgMissing', json_quote((SELECT w.value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'want')) AS w, 元 WHERE CASE WHEN json_valid(t) THEN coalesce((SELECT s.value FROM json_each(t, '$.scripts') AS s WHERE s.key = w.value), '') ELSE '' END IN ('', 0) ORDER BY w.key LIMIT 1));
