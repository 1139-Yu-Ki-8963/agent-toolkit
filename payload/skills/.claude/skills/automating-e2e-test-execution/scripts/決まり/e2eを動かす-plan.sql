-- 実行しない行と、実行の順を決める。実行しない行は、突き合わせの修正の提案の根拠が決まった語で始まる行と、仮の番号の利用者かデータを持つ行
CREATE VIEW 元 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'match') AS m, (SELECT 中身 FROM 値 WHERE 名前 = 'mdRows') AS r, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'stage') AS stage, rtrim((SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'results'), '/') AS res, (SELECT json_extract(中身, '$') FROM 値 WHERE 名前 = 'cases') AS cases;
-- 仮の番号の利用者かデータを持つ行は、前提条件の文の「だれ:」の呼び名か「データ:」が仮-番号を持つ行
-- NUL の字は SQL の関数に渡すとそこで切れるので、JSON の字の上で、仮の番号にも区切りにもならない x に替えてから読む(先に \\ を \u005c に書き替え、字としての \u0000 を替えないようにする)
CREATE VIEW 前提 AS SELECT x.key AS n, CAST(json_extract(x.value, '$.id') AS TEXT) AS id, replace(replace(x.value -> '$.pre', '\\', '\u005c'), '\u0000', 'x') ->> '$' AS pre FROM 元, json_each(元.r) AS x;
CREATE VIEW 行 AS SELECT n, id,
  regexp('仮-\d+', coalesce(全部の語('だれ: ([^。]+)。', pre) ->> 0, ''))
  OR regexp('仮-\d+', coalesce(全部の語('データ: (.+)。\s*$', pre) ->> 0, '')) AS undecided
FROM 前提;
CREATE VIEW 提案 AS SELECT x.key AS n, coalesce(CAST(json_extract(x.value, '$.ID') AS TEXT), 'undefined') AS id FROM 元, json_each(CASE WHEN json_type(元.m, '$."テストケースの修正の提案"') = 'array' THEN json_extract(元.m, '$."テストケースの修正の提案"') ELSE '[]' END) AS x
  WHERE x.type = 'object' AND (instr(coalesce(json_extract(x.value, '$."根拠"'), ''), 'テストケースの手順を、この e2e の道具ではそのまま行えない') = 1 OR instr(coalesce(json_extract(x.value, '$."根拠"'), ''), 'テストケースが画面の URL を決めていない') = 1);
CREATE VIEW 実行しない AS SELECT id, min(g * 1000000 + n) AS k FROM (SELECT 1 AS g, n, id FROM 提案 UNION ALL SELECT 2, n, id FROM 行 WHERE undecided) GROUP BY id;
CREATE VIEW 実行する AS SELECT n, id FROM 行 WHERE id NOT IN (SELECT id FROM 実行しない);
CREATE VIEW 順 AS
  SELECT 1 AS g, 0 AS n, json_object('name', 'all-1', 'output', res || '/all-1', 'args', json_array(cases || '/'), 'want', json((SELECT json_group_array(id) FROM (SELECT id FROM 実行する ORDER BY n))), 'all', json('true')) AS j FROM 元
  UNION ALL SELECT 2, 0, json_object('name', 'all-2', 'output', res || '/all-2', 'args', json_array(cases || '/'), 'want', json((SELECT json_group_array(id) FROM (SELECT id FROM 実行する ORDER BY n))), 'all', json('true')) FROM 元
  UNION ALL SELECT 3, n, json_object('name', 'single-' || stage || '-' || id, 'output', res || '/single/' || stage || '-' || id, 'args', json_array(cases || '/' || stage || '-' || id || '.e2e.ts'), 'want', json_array(id), 'all', json('false')) FROM 実行する, 元;
CREATE VIEW 出力(名前, 値) AS
  SELECT 'ids', (SELECT json_group_array(id) FROM (SELECT id FROM 行 ORDER BY n))
  UNION ALL SELECT 'notRun', (SELECT json_group_array(id) FROM (SELECT id FROM 実行しない ORDER BY k))
  UNION ALL SELECT 'runIds', (SELECT json_group_array(id) FROM (SELECT id FROM 実行する ORDER BY n))
  UNION ALL SELECT 'plan', (SELECT json_group_array(json(j)) FROM (SELECT j FROM 順 ORDER BY g, n));
