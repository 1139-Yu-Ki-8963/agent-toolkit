-- 実行の方法の確認の report.json から、合格した試しのテストの題名と、落ちたテストを読む。読めない report は 0 件
CREATE VIEW 本文 AS SELECT CASE WHEN json_valid(t) THEN t ELSE '{}' END AS j FROM (SELECT json_extract(中身, '$') AS t FROM 値 WHERE 名前 = 'report');
CREATE VIEW 行 AS SELECT x.key AS n, json_extract(x.value, '$.status') AS status, json_extract(x.value, '$.titlePath') AS titles
  FROM 本文, json_each(CASE WHEN json_type(本文.j, '$.run.results') = 'array' THEN json_extract(本文.j, '$.run.results') ELSE '[]' END) AS x
  WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 文 AS
  SELECT 1 AS g, n, json_extract(titles, '$[#-1]') AS line FROM 行 WHERE status = 'passed'
  UNION ALL SELECT 2, n, (SELECT group_concat(value, ' > ') FROM (SELECT value FROM json_each(titles) ORDER BY key)) || ': ' || coalesce(status, 'undefined') FROM 行 WHERE status IS NOT 'passed';
CREATE VIEW 出力(名前, 値) AS
  SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 文 ORDER BY g, n))
  UNION ALL SELECT 'passedCount', CAST((SELECT count(*) FROM 文 WHERE g = 1) AS TEXT);
