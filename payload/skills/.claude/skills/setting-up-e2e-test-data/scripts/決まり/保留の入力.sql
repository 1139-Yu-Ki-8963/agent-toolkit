-- 決まり/hold-rows.sql が、保留にした行を足した後の計画を、../共通/references/準備の3つのJSON.sql の入力「中身」にするために置く
CREATE VIEW 引 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir, (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage, (SELECT 値 FROM 値 WHERE 名前 = '保留のパス') AS 一覧;
CREATE VIEW 計画の先 AS SELECT *, rtrim(dir, '/') || '/cases/' || stage || '/テストデータの計画.json' AS 先 FROM 引;
CREATE TABLE 計画 AS SELECT 読み解く(全文(先)) AS j FROM 計画の先;
CREATE TABLE 渡した行 AS SELECT x.key AS i, x.type, CASE WHEN x.type = 'object' THEN x.value END AS o FROM ファイル f, json_each(CASE WHEN json_type(f.中身) = 'array' THEN f.中身 ELSE '[]' END) x WHERE f.名前 = '保留';
CREATE VIEW 渡した AS SELECT i, CASE WHEN json_type(o, '$."ID"') = 'text' THEN o ->> '$."ID"' END AS id,
  CASE WHEN json_type(o, '$."理由"') = 'text' THEN trim(o ->> '$."理由"', char(32, 9, 10, 11, 12, 13, 160, 12288, 65279)) END AS 理由 FROM 渡した行;
-- 同じ ID は理由を置き換える。前からある行を残し、渡した行を(同じ ID は後の物)後ろに足す
CREATE TABLE 保留の行 AS
  SELECT 0 AS o, x.key AS i, x.value AS v FROM 計画, json_each(CASE WHEN json_type(j, '$."保留にした行"') = 'array' THEN j -> '$."保留にした行"' ELSE '[]' END) x
    WHERE NOT EXISTS (SELECT 1 FROM 渡した r WHERE r.id IS (x.value ->> '$."ID"'))
  UNION ALL SELECT 1, i, json_object('ID', id, '理由', 理由) FROM 渡した a WHERE NOT EXISTS (SELECT 1 FROM 渡した b WHERE b.id IS a.id AND b.i > a.i);
CREATE TABLE 後 AS SELECT json_set(CASE WHEN json_type(j) = 'object' THEN j ELSE '{}' END, '$."保留にした行"', json((SELECT json_group_array(json(v)) FROM (SELECT v FROM 保留の行 ORDER BY o, i)))) AS j FROM 計画;
INSERT INTO ファイル SELECT '中身', '', j FROM 後;
