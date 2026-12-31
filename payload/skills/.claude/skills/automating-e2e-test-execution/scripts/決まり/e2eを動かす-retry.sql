-- retries 2 の実行の status を、tests の 1 件ごとに記録する。ないときは「ない」、2 件以上は「,」でつなぐ
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 出力(名前, 値) AS SELECT 'tests', (SELECT json_group_array(json(j)) FROM (SELECT json_set(t.value, '$.retryStatus', coalesce(
  (SELECT group_concat(s, ',') FROM (SELECT coalesce(x.status, '') AS s FROM テスト x WHERE x.file = json_extract(t.value, '$.file') AND (json_extract(t.value, '$.title') IS NULL OR x.title = json_extract(t.value, '$.title')) ORDER BY x.n)), 'ない')) AS j
  FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'tests')) AS t ORDER BY t.key));
