-- 行 select-breaks(決まり/e2eを動かす.json)の、返事を読む前後の計算。値(名前, 中身=JSON)を読み、表「出力」(名前, 値=JSON)を作る
-- results があるときは、直すところの件数(人が決める指摘でない件数)と、件数を数えられない指摘があるときの文(壊れ。ないときは null)
-- got があるときは、返事を読んだ結果の chosen(番号と候補の名前の組の並び)と、番号ごとの候補の名前の組の並び(pairs)を、番号を欄の名前にした形にする。同じ番号は後の組を使う
CREATE VIEW v(名, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW r AS SELECT CAST(e.key AS INTEGER) AS i, e.type AS t, CASE WHEN e.type = 'object' THEN e.value ELSE '{}' END AS x FROM v, json_each(v.j) e WHERE v.名 = 'results';
CREATE VIEW 壊れ(i, 文) AS SELECT i, CASE
    WHEN t = 'null' THEN 'Cannot read properties of null (reading ''properties'')'
    WHEN json_type(x, '$.properties') IS NULL THEN 'Cannot read properties of undefined (reading ''decision_needed'')'
    WHEN json_type(x, '$.properties') = 'null' THEN 'Cannot read properties of null (reading ''decision_needed'')' END FROM r;
CREATE VIEW 組(名, k, 番号, 中) AS SELECT v.名, CAST(e.key AS INTEGER), e.value ->> '$[0]', e.value -> '$[1]'
  FROM v, json_each(CASE v.名 WHEN 'got' THEN v.j -> '$.chosen' ELSE v.j END) e WHERE v.名 IN ('got', 'pairs');
CREATE VIEW 欄(名, j) AS SELECT 名, json_group_object(番号, json(中)) FROM 組 WHERE (名, k) IN (SELECT 名, max(k) FROM 組 GROUP BY 名, 番号) GROUP BY 名;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
-- JavaScript の真偽と同じく、欄がないか、null、false、0、空の字の指摘を数える
INSERT INTO 出力 SELECT '件数', count(*) FILTER (WHERE json_type(x, '$.properties.decision_needed') IS NULL OR json_type(x, '$.properties.decision_needed') IN ('null', 'false')
    OR (json_type(x, '$.properties.decision_needed') IN ('integer', 'real') AND x ->> '$.properties.decision_needed' = 0)
    OR (json_type(x, '$.properties.decision_needed') = 'text' AND json_quote(x ->> '$.properties.decision_needed') = '""'))
  FROM r WHERE EXISTS (SELECT 1 FROM v WHERE 名 = 'results');
INSERT INTO 出力 SELECT '壊れ', json_quote((SELECT 文 FROM 壊れ WHERE 文 IS NOT NULL ORDER BY i LIMIT 1)) FROM v WHERE 名 = 'results';
-- 直す番号は重ねず、初めて出た順にする。直さない番号も重ねず、順は初めの組、理由は後の組を使う
CREATE VIEW 直す(j) AS SELECT json_group_array(n ORDER BY k) FROM (SELECT e.value AS n, min(e.key) AS k FROM v, json_each(v.j -> '$.fix') e WHERE v.名 = 'got' GROUP BY e.value);
CREATE VIEW 直さない組(k, n, 組) AS SELECT e.key, e.value ->> '$[0]', e.value FROM v, json_each(v.j -> '$.skip') e WHERE v.名 = 'got';
CREATE VIEW 直さない(j) AS SELECT json_group_array(json(s.組) ORDER BY g.初) FROM (SELECT min(k) AS 初, max(k) AS 後 FROM 直さない組 GROUP BY n) g JOIN 直さない組 s ON s.k = g.後;
INSERT INTO 出力 SELECT 'reply', json_set(j, '$.fix', json((SELECT j FROM 直す)), '$.skip', json((SELECT j FROM 直さない)), '$.chosen', json(ifnull((SELECT j FROM 欄 WHERE 名 = 'got'), '{}'))) FROM v WHERE 名 = 'got';
INSERT INTO 出力 SELECT 'labels', ifnull((SELECT j FROM 欄 WHERE 名 = 'pairs'), '{}') FROM v WHERE 名 = 'pairs';
