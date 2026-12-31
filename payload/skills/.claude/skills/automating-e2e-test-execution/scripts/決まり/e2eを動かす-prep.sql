-- 準備の検査 4 と 5 の合否。計画の ID がテストケースの JSON と 1 行ずつ同じで、4 つの列が空でなく、作るデータが「なし」でない行ごとの群が合格する
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'rep') AS rep, (SELECT 中身 FROM 値 WHERE 名前 = 'plan') AS t, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'planPath') AS path, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'stage') AS stage;
CREATE VIEW テスト AS SELECT x.key AS n, x.value AS x, json_extract(x.value, '$.file') AS file, json_extract(x.value, '$.status') AS status, CASE coalesce(json_type(x.value, '$.status'), 'undefined') WHEN 'undefined' THEN 'undefined' WHEN 'null' THEN 'null' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE json_extract(x.value, '$.status') END AS shown, coalesce(json_extract(x.value, '$.titlePath[#-1]'), '') AS title, json_extract(x.value, '$.titlePath[0]') AS head
  FROM 元, json_each(CASE WHEN json_type(元.rep, '$.results') = 'array' THEN json_extract(元.rep, '$.results') ELSE '[]' END) AS x WHERE x.type = 'object' AND json_extract(x.value, '$.selected') AND json_extract(x.value, '$.kind') = 'test';
CREATE VIEW 列名 AS SELECT c.key AS n, c.value AS name, (SELECT key FROM 元, json_each(t, '$.cols') WHERE value = c.value) AS i FROM json_each('["ID","作るデータ","消し方","読むデータ","fixture"]') AS c;
CREATE VIEW ID列 AS SELECT (SELECT i FROM 列名 WHERE name = 'ID') AS idc, (SELECT i FROM 列名 WHERE name = '作るデータ') AS makec;
CREATE VIEW 計画 AS SELECT r.key AS n, r.value AS r, json_extract(r.value, '$[' || idc || ']') AS id, json_extract(r.value, '$[' || makec || ']') AS make FROM 元, ID列, json_each(t, '$.rows') AS r;
CREATE VIEW md AS SELECT r.key AS n, json_extract(r.value, '$[0]') AS id FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'caseRows')) AS r;
CREATE VIEW 群 AS SELECT p.n, p.id, '[準備] ' || (SELECT stage FROM 元) || '-' || coalesce(p.id, 'undefined') AS name FROM 計画 p, ID列 WHERE ID列.idc IS NOT NULL AND ID列.makec IS NOT NULL AND p.make IS NOT 'なし';
CREATE VIEW 違反 AS
  SELECT 1 AS g, key AS n, 0 AS s, value AS v FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'setup'))
  UNION ALL SELECT 2, c.n, 0, path || ': 列「' || c.name || '」がない' FROM 列名 c, 元 WHERE c.i IS NULL
  UNION ALL SELECT 3, md.n, 0, path || ': ' || md.id || ' の行が ' || (SELECT count(*) FROM 計画 p WHERE p.id IS md.id) || ' 行ある(1 行のはず)' FROM md, 元 WHERE (SELECT count(*) FROM 計画 p WHERE p.id IS md.id) <> 1
  UNION ALL SELECT 4, min(p.n), 0, path || ': ' || coalesce(p.id, 'undefined') || ' はテストケースの JSON にない行' FROM 計画 p, 元, ID列 WHERE ID列.idc IS NOT NULL AND p.id NOT IN (SELECT id FROM md) GROUP BY p.id
  UNION ALL SELECT 5, p.n, c.n, path || ': ' || coalesce(p.id, json_extract(p.r, '$[0]'), '') || ' の列「' || c.name || '」が空' FROM 計画 p, 列名 c, 元 WHERE c.name <> 'ID' AND c.i IS NOT NULL AND coalesce(json_extract(p.r, '$[' || c.i || ']'), '') IN ('', 0)
  UNION ALL SELECT 6, key, 0, value FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'prep'))
  UNION ALL SELECT 7, g.n, 0, 'work/results/prep/report.json: 「' || g.name || '」のテストがない' FROM 群 g WHERE NOT EXISTS(SELECT 1 FROM テスト t WHERE t.head = g.name)
  UNION ALL SELECT 7, g.n, 1 + t.n, 'work/results/prep/report.json: 「' || g.name || '」が ' || t.shown FROM 群 g JOIN テスト t ON t.head = g.name WHERE t.status IS NOT 'passed';
CREATE VIEW 出力(名前, 値) AS SELECT 'prepResult', json_object(
  'passed', json(CASE WHEN EXISTS(SELECT 1 FROM 違反) THEN 'false' ELSE 'true' END),
  'failedIds', json((SELECT json_group_array(id) FROM (SELECT g.id FROM 群 g WHERE NOT EXISTS(SELECT 1 FROM テスト t WHERE t.head = g.name) OR EXISTS(SELECT 1 FROM テスト t WHERE t.head = g.name AND t.status IS NOT 'passed') ORDER BY g.n))),
  'violations', json((SELECT json_group_array(v) FROM (SELECT v FROM 違反 ORDER BY g, n, s))));
