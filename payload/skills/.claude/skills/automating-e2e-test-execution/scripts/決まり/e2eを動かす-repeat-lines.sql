-- ID ごとの合格の回数の行
CREATE VIEW テスト AS SELECT t.key AS k, t.value AS t, json_extract(t.value, '$.id') || CASE WHEN json_extract(t.value, '$.title') IS NULL THEN '' ELSE '(' || json_extract(t.value, '$.title') || ')' END AS name FROM json_each((SELECT 中身 FROM 値 WHERE 名前 = 'tests')) AS t;
CREATE VIEW 行 AS
  SELECT k, 0 AS s, name || ': ' || json_extract(t, '$.output') || ' で ' || json_extract(t, '$.total') || ' 回のうち ' || json_extract(t, '$.passed') || ' 回合格' AS line FROM テスト
  UNION ALL SELECT k, 1, name || ': work/results/retry の status ' || json_extract(t, '$.retryStatus') FROM テスト WHERE json_extract(t, '$.retryStatus') IS NOT NULL;
CREATE VIEW 出力(名前, 値) AS SELECT 'lines', (SELECT json_group_array(line) FROM (SELECT line FROM 行 ORDER BY k, s));
