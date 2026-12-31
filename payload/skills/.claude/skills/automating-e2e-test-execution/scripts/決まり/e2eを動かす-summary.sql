-- 実行の結果の行と、次に直す落ちたテストの ID と、終了コード
CREATE VIEW 実行 AS SELECT r.key AS k, r.value AS r FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'runs')) AS r;
CREATE VIEW 行 AS
  SELECT 1 AS g, k, 0 AS s, 0 AS n, '実行 ' || json_extract(r, '$.name') || '(' || json_extract(r, '$.output') || '): ' || CASE WHEN json_extract(r, '$.passed') THEN '合格' ELSE '不合格' END AS line FROM 実行
  UNION ALL SELECT 1, k, 1, v.key, json_extract(r, '$.name') || ': ' || v.value FROM 実行, json_each(r, '$.violations') AS v
  UNION ALL SELECT 1, k, 2, f.key, json_extract(r, '$.name') || ': ' || json_extract(f.value, '$.id') || ' ' || json_extract(f.value, '$.file') || ' ' || json_extract(f.value, '$.status') FROM 実行, json_each(r, '$.failed') AS f
  UNION ALL SELECT 2, 0, 0, 0, '実行しない行:' || (SELECT group_concat(value, '、') FROM (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'notRun')) ORDER BY key)) WHERE json_array_length((SELECT 中身 FROM 値 WHERE 名前 = 'notRun')) > 0;
CREATE VIEW 残り AS SELECT json_extract(f.value, '$.id') AS id, min(k * 1000000 + f.key) AS o FROM 実行, json_each(r, '$.failed') AS f
  WHERE json_extract(f.value, '$.id') NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'except'))) GROUP BY 1;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 行 ORDER BY g, k, s, n))
  UNION ALL SELECT 'remaining', (SELECT json_group_array(id) FROM (SELECT id FROM 残り ORDER BY o))
  UNION ALL SELECT 'code', CASE WHEN EXISTS(SELECT 1 FROM 実行 WHERE NOT json_extract(r, '$.passed')) THEN '1' ELSE '0' END;
