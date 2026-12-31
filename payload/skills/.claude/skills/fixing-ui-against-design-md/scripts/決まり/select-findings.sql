-- 返事か承認から読んだ番号(got)と指摘の一覧(list、results)から、選んだ指摘、直す前の文、選んだ指摘の中身を作る
CREATE VIEW in_(名前, j) AS SELECT 名前, 中身 FROM 値;
CREATE VIEW got AS SELECT j FROM in_ WHERE 名前 = 'got';
CREATE TABLE e AS SELECT CAST(x.key AS INTEGER) AS i, x.value ->> 'number' AS n, x.value AS x FROM json_each((SELECT j FROM in_ WHERE 名前 = 'list')) x
  WHERE ifnull(x.value ->> 'status', '') NOT IN ('直さないと決めた箇所への、別の決まりの指摘', 'なくなった');
CREATE TABLE byn AS SELECT n, x, x ->> 'needs_value' AS need, x ->> 'status' AS status, iif(json_type(x, '$.fix_after') IS 'array', json_array_length(x, '$.fix_after'), NULL) AS plans
  FROM e WHERE i IN (SELECT max(i) FROM e GROUP BY n);
CREATE UNIQUE INDEX by_n ON byn(n);
CREATE TABLE rec AS SELECT n, k FROM (SELECT CAST(r.key AS INTEGER) AS i, r.value ->> '$.properties.number' AS n, r.value ->> '$.properties.勧める案' AS k,
  json_type(r.value, '$.properties.勧める案') AS t FROM json_each((SELECT j FROM in_ WHERE 名前 = 'results')) r) WHERE t = 'integer' GROUP BY n HAVING max(i) >= 0;
CREATE TABLE skip AS SELECT n, reason, o FROM (SELECT s.value ->> '$[0]' AS n, s.value ->> '$[1]' AS reason, CAST(s.key AS INTEGER) AS o FROM got, json_each(got.j, '$.skip') s) GROUP BY n HAVING max(o) >= 0;
CREATE TABLE plans AS SELECT p.key AS k, CAST(p.key AS INTEGER) AS n, p.value AS v FROM got, json_each(got.j, '$.plans') p;
CREATE VIEW vals AS SELECT CAST(p.key AS INTEGER) AS n, p.value AS v, p.type AS t FROM got, json_each(got.j, '$.values') p;
-- asked は返事に番号で書かれた指摘。fix は、それに「全部直して」の指摘を追加し、直さない指摘を除いたもの(o は読んだ順)
CREATE TABLE asked AS SELECT f.value AS n, min(CAST(f.key AS INTEGER)) AS o FROM got, json_each(got.j, '$.fix') f WHERE f.value NOT IN (SELECT n FROM skip) GROUP BY f.value;
CREATE TABLE fix AS SELECT n, min(o) AS o FROM (SELECT n, o FROM asked
  UNION ALL SELECT byn.n, 1000000 + e.i FROM got, e JOIN byn ON byn.n = e.n WHERE got.j ->> 'all' AND ifnull(e.x ->> 'status', '') <> '直さないと決めた' AND ifnull(e.x ->> 'needs_value', '') = ''
    AND e.n NOT IN (SELECT n FROM skip)) GROUP BY n;
CREATE TABLE why(a INTEGER, b INTEGER, t TEXT);
INSERT INTO why SELECT 1, CAST(b.key AS INTEGER), b.value FROM got, json_each(got.j, '$.bad') b;
INSERT INTO why SELECT 2, fix.o, CASE
    WHEN byn.need = '手' AND ((SELECT j FROM in_ WHERE 名前 = 'approved') = 'true' OR fix.n IN (SELECT n FROM asked)) THEN fix.n || ' は、値の決まらない箇所を手で直す指摘なので、番号で頼めない'
    WHEN byn.need = '値' AND v.n IS NULL THEN fix.n || ' は値が要る指摘なので、「' || fix.n || ' は (値) で直して」の形で値を添える'
    WHEN ifnull(byn.need, '') = '' AND v.n IS NOT NULL THEN fix.n || ' は値が要らない指摘なので、値を指定できない'
    WHEN v.n IS NOT NULL AND ifnull(byn.need, '') <> '手' AND NOT (v.t = 'integer' AND v.v >= 1) THEN fix.n || ' の値は 1 以上の整数にする' END
  FROM fix JOIN byn ON byn.n = fix.n LEFT JOIN vals v ON v.n = fix.n;
DELETE FROM why WHERE t IS NULL;
INSERT INTO why SELECT 3, 0, '直す指摘がない。値が要る指摘は「' || n || ' は (値) で直して」の形で値を添える' FROM (SELECT n FROM e WHERE x ->> 'needs_value' = '値' AND ifnull(x ->> 'status', '') <> '直さないと決めた' ORDER BY i LIMIT 1)
  WHERE NOT EXISTS(SELECT 1 FROM fix) AND NOT EXISTS(SELECT 1 FROM skip) AND NOT EXISTS(SELECT 1 FROM why);
-- 選ぶ案。決めてもらう指摘は「案 2 で」か「勧める案で」、案が 2 つ以上の指摘は勧める案か 1
CREATE TABLE auto AS SELECT fix.n, CASE WHEN byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'allPlan' IS NOT NULL THEN got.j ->> 'allPlan'
    WHEN r.k BETWEEN 1 AND byn.plans AND (byn.plans >= 2 OR (byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'useRec')) THEN r.k
    WHEN byn.plans >= 2 OR (byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'useRec') THEN 1 END AS v,
  byn.x ->> 'decision_needed' IS 1 AND got.j ->> 'allPlan' IS NULL AND got.j ->> 'useRec' AND NOT ifnull(r.k BETWEEN 1 AND byn.plans, 0) AS noRec
  FROM got, fix JOIN byn ON byn.n = fix.n LEFT JOIN rec r ON r.n = fix.n WHERE byn.plans IS NOT NULL AND CAST(fix.n AS TEXT) NOT IN (SELECT k FROM plans);
INSERT INTO plans SELECT CAST(n AS TEXT), n, v FROM auto WHERE v IS NOT NULL;
INSERT INTO why SELECT 4, p.n, p.k || ' は案 ' || p.v FROM plans p JOIN byn ON byn.n = p.n JOIN fix ON fix.n = p.n WHERE byn.plans IS NULL OR p.v < 1 OR p.v > byn.plans;
CREATE VIEW unknown AS SELECT n FROM (SELECT n FROM fix UNION SELECT n FROM skip UNION SELECT n FROM plans) WHERE n NOT IN (SELECT n FROM byn) ORDER BY n;
-- 値の要る指摘は、指定された値を案の {値} に入れる。jsx と tsx だけが、数の属性の値を {} で書く
CREATE VIEW fill AS SELECT fix.n, v.v, byn.x, lower(byn.x ->> 'file') AS file FROM fix JOIN byn ON byn.n = fix.n JOIN vals v ON v.n = fix.n;
CREATE TABLE filled AS SELECT f.n, json_set(f.x, '$.user_value', f.v,
    '$.fix_after', CASE WHEN json_type(f.x, '$.fix_after') = 'array' THEN json((SELECT json_group_array(replace(replace(a.value, '={値}', iif(f.file GLOB '*.jsx' OR f.file GLOB '*.tsx', '={' || f.v || '}', '="' || f.v || '"')), '{値}', f.v) ORDER BY a.key) FROM json_each(f.x, '$.fix_after') a))
      ELSE replace(replace(f.x ->> 'fix_after', '={値}', iif(f.file GLOB '*.jsx' OR f.file GLOB '*.tsx', '={' || f.v || '}', '="' || f.v || '"')), '{値}', f.v) END,
    '$.other_changes', json((SELECT json_group_array(json((SELECT json_group_array(json(json_set(c.value, '$.after',
        replace(replace(c.value ->> 'after', '={値}', iif(lower(c.value ->> 'file') GLOB '*.jsx' OR lower(c.value ->> 'file') GLOB '*.tsx', '={' || f.v || '}', '="' || f.v || '"')), '{値}', f.v))) ORDER BY c.key) FROM json_each(g.value) c)) ORDER BY g.key) FROM json_each(f.x, '$.other_changes') g))) AS x
  FROM fill f;
CREATE VIEW blank(c) AS SELECT ' ' || char(9, 10, 11, 12, 13, 160, 12288, 65279);
CREATE TABLE chosen AS SELECT fix.n, ifnull(f.x, byn.x) AS x, iif(byn.x ->> 'weight' IS '直す', 0, 1) AS rank,
    CASE WHEN p.k IS NOT NULL THEN iif(p.v < 1, 1000001, p.v) WHEN r.k BETWEEN 1 AND byn.plans THEN r.k ELSE 1 END - 1 AS k
  FROM fix JOIN byn ON byn.n = fix.n LEFT JOIN filled f ON f.n = fix.n LEFT JOIN plans p ON p.k = CAST(fix.n AS TEXT) LEFT JOIN rec r ON r.n = fix.n;
CREATE VIEW changes AS SELECT n, (SELECT json_group_array(json_object('file', c.value ->> 'file', 'before', c.value ->> 'before', 'occurrence', ifnull(c.value ->> 'occurrence', 1), 'after', c.value ->> 'after') ORDER BY c.key)
    FROM json_each(chosen.x, '$.other_changes[' || k || ']') c) AS j FROM chosen
  WHERE json_type(x, '$.other_changes[' || k || ']') IS 'array' AND json_array_length(x, '$.other_changes[' || k || ']') > 0;
CREATE VIEW looks AS SELECT n, v FROM (SELECT n, CASE WHEN json_type(x, '$.after_look') IS 'array' THEN iif(json_type(x, '$.after_look[' || k || ']') IS 'text', x ->> ('$.after_look[' || k || ']'), NULL)
    WHEN json_type(x, '$.after_look') IS 'text' THEN x ->> 'after_look' END AS v FROM chosen) WHERE v <> '';
CREATE VIEW places AS SELECT n, json_object('line', x ->> 'line', 'line_end', x ->> 'line_end', 'before', x ->> 'fix_before') AS j FROM chosen, blank
  WHERE x ->> 'line_end' > x ->> 'line' AND json_type(x, '$.fix_before') IS 'text' AND trim(x ->> 'fix_before', c) <> '';
CREATE VIEW waiting AS SELECT byn.need, e.n FROM e JOIN byn ON byn.n = e.n AND e.i = (SELECT max(k.i) FROM e k WHERE k.n = e.n)
  WHERE byn.need IN ('値', '手') AND ifnull(byn.status, '') <> '直さないと決めた' AND e.n NOT IN (SELECT n FROM fix) AND e.n NOT IN (SELECT n FROM skip);
CREATE VIEW parts(o, k, v) AS
  SELECT 1, 'fix', (SELECT json_group_array(n ORDER BY rank, n) FROM chosen)
  UNION ALL SELECT 2, 'skip', (SELECT json_group_array(json_object('number', n, 'reason', reason) ORDER BY n) FROM skip)
  UNION ALL SELECT 3, 'plans', (SELECT json_group_object(k, v ORDER BY n) FROM plans WHERE n IN (SELECT n FROM fix))
  UNION ALL SELECT 4, 'no_recommended', (SELECT json_group_array(n ORDER BY n) FROM auto WHERE noRec) FROM got WHERE got.j ->> 'useRec'
  UNION ALL SELECT 5, 'value_needed', json_group_array(n ORDER BY n) FROM waiting WHERE need = '値' HAVING count(*) > 0
  UNION ALL SELECT 6, 'manual_needed', json_group_array(n ORDER BY n) FROM waiting WHERE need = '手' HAVING count(*) > 0
  UNION ALL SELECT 7, 'places', json_group_object(n, json(j) ORDER BY n) FROM places HAVING count(*) > 0
  UNION ALL SELECT 8, 'changes', json_group_object(n, json(j) ORDER BY n) FROM changes HAVING count(*) > 0
  UNION ALL SELECT 9, 'looks', json_group_object(n, v ORDER BY n) FROM looks HAVING count(*) > 0;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'unknown', json_quote(ifnull((SELECT '一覧にない番号: ' || group_concat(n, '、' ORDER BY n) FROM unknown), ''));
INSERT INTO 出力 SELECT 'bad', json_quote(ifnull((SELECT '読み取れない返事: ' || group_concat(t, '、' ORDER BY a, b) FROM why), ''));
INSERT INTO 出力 SELECT 'why', json_quote((SELECT ifnull(group_concat(t, '。' ORDER BY o), '') FROM (SELECT 1 AS o, '一覧にない番号: ' || group_concat(n, '、' ORDER BY n) AS t FROM unknown HAVING count(*) > 0
  UNION ALL SELECT 2, '読み取れない返事: ' || group_concat(t, '、' ORDER BY a, b) FROM why HAVING count(*) > 0)));
INSERT INTO 出力 SELECT 'none', json_quote(NOT EXISTS(SELECT 1 FROM fix) AND NOT EXISTS(SELECT 1 FROM skip));
INSERT INTO 出力 SELECT 'out', json_group_object(k, json(v) ORDER BY o) FROM parts;
INSERT INTO 出力 SELECT 'befores', json_group_object(n, json_object('line', x ->> 'line', 'before', x ->> 'fix_before') ORDER BY n) FROM chosen, blank
  WHERE ifnull(x ->> 'kind', '') <> 'insert' AND json_type(x, '$.fix_before') IS 'text' AND trim(x ->> 'fix_before', c) <> '';
INSERT INTO 出力 SELECT 'contents', json_group_array(json(x) ORDER BY o, a, b) FROM (SELECT 1 AS o, rank AS a, n AS b, x FROM chosen UNION ALL SELECT 2, skip.n, 0, byn.x FROM skip JOIN byn ON byn.n = skip.n);
