-- 準備の検査と実行し直しの結果の行と、終了コード
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'prep') AS p;
CREATE VIEW 実行 AS SELECT r.key AS k, r.value AS r FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'runs')) AS r;
CREATE VIEW 行 AS
  SELECT 1 AS g, 0 AS k, 0 AS s, 0 AS n, '準備の検査 setup と計画と prep: ' || CASE WHEN json_extract(p, '$.passed') THEN '合格' ELSE '不合格' END AS line FROM 元 WHERE json_type(p) = 'object'
  UNION ALL SELECT 2, 0, 0, v.key, v.value FROM 元, json_each(CASE WHEN json_type(p) = 'object' THEN p ELSE '{}' END, '$.violations') AS v
  UNION ALL SELECT 3, k, 0, 0, '実行し直し ' || json_extract(r, '$.output') || ': ' || CASE WHEN json_extract(r, '$.skipped') THEN '実行していない(落ちたテストが、すべて仕分けでアプリの不具合か保留)' WHEN json_extract(r, '$.passed') THEN '合格' ELSE '不合格' END FROM 実行
  UNION ALL SELECT 3, k, 1, v.key, v.value FROM 実行, json_each(r, '$.violations') AS v
  UNION ALL SELECT 3, k, 2, 0, json_extract(r, '$.output') || ': 落ちたままのテスト ' || (SELECT group_concat(value, ',') FROM (SELECT value FROM json_each(r, '$.failedIds') ORDER BY key)) FROM 実行 WHERE json_array_length(r, '$.failedIds') > 0;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 行 ORDER BY g, k, s, n))
  UNION ALL SELECT 'code', CASE WHEN coalesce((SELECT json_extract(p, '$.passed') FROM 元), 1) AND NOT EXISTS(SELECT 1 FROM 実行 WHERE NOT json_extract(r, '$.passed')) THEN '0' ELSE '1' END;
