-- 5 回の実行の結果を、テストの題名ごとに数えて tests に追加する。出力: found、tests
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT 中身 FROM 値 WHERE 名前 = 'x') AS x, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'output') AS output;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 対象 AS SELECT t.* FROM テスト t, 元 WHERE t.file = json_extract(元.x, '$.file');
CREATE VIEW 題 AS SELECT title, min(n) AS n, sum(status IS 'passed') AS passed, count(*) AS total FROM 対象 GROUP BY title;
CREATE VIEW 追加 AS SELECT n, json_object('id', json_extract(x, '$.id'), 'file', json_extract(x, '$.file'), 'title', CASE WHEN (SELECT count(*) FROM 題) > 1 THEN title END, 'output', output, 'passed', passed, 'total', total, 'retryStatus', NULL) AS j FROM 題, 元;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'found', CASE WHEN EXISTS(SELECT 1 FROM 対象) THEN 'true' ELSE 'false' END
  UNION ALL SELECT 'tests', (SELECT json_group_array(json(j)) FROM (SELECT 0 AS g, key AS n, value AS j FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'tests')) UNION ALL SELECT 1, n, j FROM 追加 ORDER BY g, n));
