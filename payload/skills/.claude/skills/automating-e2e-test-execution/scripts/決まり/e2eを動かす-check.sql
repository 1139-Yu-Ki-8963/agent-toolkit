-- 1 回の実行の report を確かめ、確かめる行の ID ごとにテストのファイルと report の中のテストを確かめる。出力: checked
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT 中身 FROM 値 WHERE 名前 = 'one') AS one, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'cases') AS cases, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'stage') AS stage;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 違反 AS
  SELECT 1 AS g, 0 AS n, 'run.status が ' || CASE coalesce(json_type(rep, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.status') END AS v FROM 元 WHERE coalesce(json_extract(rep, '$.status'), '') <> 'passed' OR json_type(rep, '$.status') IS NOT 'text'
  UNION ALL SELECT 2, k.key, 'summary.' || k.value || ' が ' || CASE coalesce(json_type(rep, '$.summary.' || k.value), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.' || k.value) END
    FROM 元, json_each('["failed","interrupted","flaky","skipped"]') AS k
    WHERE coalesce(json_type(rep, '$.summary.' || k.value), '') NOT IN ('integer', 'real') OR json_extract(rep, '$.summary.' || k.value) <> 0
  UNION ALL SELECT 3, 0, 'summary.passed が ' || CASE coalesce(json_type(rep, '$.summary.passed'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.passed') END || '、selected が ' || CASE coalesce(json_type(rep, '$.summary.selected'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(rep, '$.summary.selected') END FROM 元
    WHERE NOT coalesce(json_extract(rep, '$.summary.selected') > 0, 0) OR json_type(rep, '$.summary.passed') IS NOT json_type(rep, '$.summary.selected') OR json_extract(rep, '$.summary.passed') IS NOT json_extract(rep, '$.summary.selected')
  UNION ALL SELECT 4, 0, 'run.errors が ' || json_array_length(rep, '$.errors') || ' 件' FROM 元 WHERE coalesce(json_array_length(rep, '$.errors'), 0) > 0;
CREATE VIEW ファイル AS SELECT f.value AS f, substr(f.value, length(stage) + 2, length(f.value) - length(stage) - 1 - length('.e2e.ts')) AS id
  FROM 元, json_each((SELECT 中身 FROM 値 WHERE 名前 = 'files')) AS f WHERE substr(f.value, -length('.e2e.ts')) = '.e2e.ts';
CREATE VIEW 確かめる行 AS SELECT w.key AS n, w.value AS id, cases || '/' || stage || '-' || w.value || '.e2e.ts' AS file, stage || '-' || w.value || '.e2e.ts' AS base FROM 元, json_each(元.one, '$.want') AS w;
CREATE VIEW 落ち AS
  SELECT 1 AS g, n, id, file, CASE
      WHEN NOT EXISTS(SELECT 1 FROM ファイル WHERE f = base) THEN 'ファイルがない'
      WHEN NOT EXISTS(SELECT 1 FROM テスト t WHERE t.file = w.file) THEN 'report の件数 0'
      ELSE (SELECT group_concat(s, '、') FROM (SELECT CASE WHEN (SELECT count(*) FROM テスト t2 WHERE t2.file = w.file) > 1 THEN t.shown || '(' || t.title || ')' ELSE t.shown END AS s
        FROM テスト t WHERE t.file = w.file AND t.status IS NOT 'passed' ORDER BY t.n)) END AS status
    FROM 確かめる行 w
  UNION ALL SELECT 2, row_number() OVER (ORDER BY f), id, (SELECT cases FROM 元) || '/' || f,
      CASE WHEN id NOT IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'ids'))) THEN 'MD にない行' WHEN id IN (SELECT value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'notRun'))) THEN '実行しない行のファイル' END
    FROM ファイル WHERE (SELECT json_extract(one, '$.all') FROM 元);
CREATE VIEW 出力(名前, 値) AS SELECT 'checked', json_object('name', json_extract(one, '$.name'), 'output', json_extract(one, '$.output'),
  'passed', json(CASE WHEN NOT EXISTS(SELECT 1 FROM 違反) AND NOT EXISTS(SELECT 1 FROM 落ち WHERE status IS NOT NULL) THEN 'true' ELSE 'false' END),
  'failed', json((SELECT json_group_array(json_object('id', id, 'file', file, 'status', status)) FROM (SELECT * FROM 落ち WHERE status IS NOT NULL ORDER BY g, n))),
  'violations', json((SELECT json_group_array(v) FROM (SELECT v FROM 違反 ORDER BY g, n)))) FROM 元;
