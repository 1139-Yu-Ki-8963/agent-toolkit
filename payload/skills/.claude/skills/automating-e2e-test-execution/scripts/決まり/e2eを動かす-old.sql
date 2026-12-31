-- 前の実行の report.json を読み、落ちたテストがすべて数えない ID かを見る
CREATE VIEW 本文 AS SELECT (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'text') AS t;
CREATE VIEW 元 AS SELECT CASE WHEN json_valid(t) AND json_type(t) IS NOT 'null' THEN coalesce(json_extract(t, '$.run'), '{}') ELSE '{}' END AS rep, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'pre') AS pre FROM 本文;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 落ち AS SELECT CASE WHEN substr(file, 1, length(pre)) = pre AND substr(file, -7) = '.e2e.ts' THEN substr(file, length(pre) + 1, length(file) - length(pre) - 7) END AS id FROM テスト, 元 WHERE status IS NOT 'passed';
CREATE VIEW 出力(名前, 値) AS
  SELECT 'oldBad', CASE WHEN coalesce(json_valid(t), 0) AND json_type(CASE WHEN json_valid(t) THEN t ELSE '0' END) IS NOT 'null' THEN 'false' ELSE 'true' END FROM 本文
  UNION ALL SELECT 'skip', CASE WHEN EXISTS(SELECT 1 FROM 落ち) AND NOT EXISTS(SELECT 1 FROM 落ち WHERE id IS NULL OR id NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'except')))) THEN 'true' ELSE 'false' END;
