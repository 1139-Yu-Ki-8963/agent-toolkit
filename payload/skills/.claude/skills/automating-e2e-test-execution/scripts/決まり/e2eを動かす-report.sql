-- report の確かめ: 選んだテストのすべてが合格し、flaky、interrupted、skipped、run.errors が 0 件。
-- except の ID(仕分けで、アプリの不具合か保留に分かれた行)のテストは、落ちても違反にしない。出力: violations、failedIds
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'pre') AS pre, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'file') AS f;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 落ち AS SELECT t.n, CASE WHEN substr(file, 1, length(pre)) = pre AND substr(file, -7) = '.e2e.ts' THEN substr(file, length(pre) + 1, length(file) - length(pre) - 7) END AS id, t.file, t.shown FROM テスト t, 元 WHERE t.status IS NOT 'passed';
CREATE VIEW 残る AS SELECT * FROM 落ち WHERE id IS NULL OR id NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'except')));
-- 数えない ID の落ちたテストがないときは、もとの確かめ(元どおり 1)
CREATE VIEW 元どおり AS SELECT (SELECT count(*) FROM 残る) = (SELECT count(*) FROM 落ち) AS y;
CREATE VIEW 違反 AS
  SELECT 1 AS g, 0 AS n, f || ': run.status が ' || CASE coalesce(json_type(rep, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.status') END AS v FROM 元, 元どおり WHERE y AND (json_type(rep, '$.status') IS NOT 'text' OR json_extract(rep, '$.status') <> 'passed')
  UNION ALL SELECT 2 AS g, k.key AS n, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'file') || ': summary.' || k.value || ' が ' || CASE coalesce(json_type(rep, '$.summary.' || k.value), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.' || k.value) END AS v
    FROM 元, json_each('["failed","interrupted","flaky","skipped"]') AS k
    WHERE (coalesce(json_type(rep, '$.summary.' || k.value), '') NOT IN ('integer', 'real') OR json_extract(rep, '$.summary.' || k.value) <> 0) AND (SELECT y FROM 元どおり)
  UNION ALL SELECT 3, 0, f || ': summary.passed が ' || CASE coalesce(json_type(rep, '$.summary.passed'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.passed') END || '、selected が ' || CASE coalesce(json_type(rep, '$.summary.selected'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.selected') END FROM 元, 元どおり
    WHERE y AND (NOT coalesce(json_extract(rep, '$.summary.selected') > 0, 0) OR json_type(rep, '$.summary.passed') IS NOT json_type(rep, '$.summary.selected') OR json_extract(rep, '$.summary.passed') IS NOT json_extract(rep, '$.summary.selected'))
  UNION ALL SELECT 4 AS g, k.key AS n, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'file') || ': summary.' || k.value || ' が ' || CASE coalesce(json_type(rep, '$.summary.' || k.value), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.' || k.value) END AS v
    FROM 元, json_each('["interrupted","flaky","skipped"]') AS k
    WHERE (coalesce(json_type(rep, '$.summary.' || k.value), '') NOT IN ('integer', 'real') OR json_extract(rep, '$.summary.' || k.value) <> 0) AND NOT (SELECT y FROM 元どおり)
  UNION ALL SELECT 5, 0, f || ': summary.selected が ' || CASE coalesce(json_type(rep, '$.summary.selected'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.selected') END FROM 元, 元どおり WHERE NOT y AND NOT coalesce(json_extract(rep, '$.summary.selected') > 0, 0)
  UNION ALL SELECT 6, r.n, f || ': ' || coalesce(r.file, 'undefined') || ' が ' || r.shown FROM 残る r, 元, 元どおり WHERE NOT y
  UNION ALL SELECT 7, 0, f || ': run.errors が ' || json_array_length(rep, '$.errors') || ' 件' FROM 元 WHERE coalesce(json_array_length(rep, '$.errors'), 0) > 0;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'violations', (SELECT json_group_array(v) FROM (SELECT v FROM 違反 ORDER BY g, n))
  UNION ALL SELECT 'failedIds', (SELECT json_group_array(id) FROM (SELECT id, min(n) AS o FROM 残る WHERE id IS NOT NULL AND id <> '' GROUP BY id ORDER BY o));
