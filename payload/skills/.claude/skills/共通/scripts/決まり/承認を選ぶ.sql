-- 目的: 直す指摘の選択のファイルの中身(sel)から、使う承認 1 件(スクリプトが書き、すべての件が指紋と規則を持ち、一覧の版と名前が今の一覧と合う最後の 1 件)と、ないときの使わない理由を決める。results を渡すと、承認から読んだ番号(got)と、一覧にある件(known)も作る
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/承認を選ぶ.sql", "渡す": {"sel": <選択のファイルの中身>, "version": "<一覧の版>", "name": "<一覧のファイルの名前>", "results": <結果の並び。任意>}}
-- 出力: chosen は {approval, why}。results を渡したときの ap は、{why} か {why: null, shaped: false} か {why: null, shaped: true, known, got}
-- 前の HTML が保存した形(欄「選んだもの」がない)と、番号だけの前の形の承認は、使わない
CREATE VIEW 入 AS SELECT (SELECT 中身 FROM 値 WHERE 名前 = 'sel') AS sel, (SELECT 中身 FROM 値 WHERE 名前 = 'version') AS version, (SELECT 中身 FROM 値 WHERE 名前 = 'name') AS name,
  (SELECT 中身 FROM 値 WHERE 名前 = 'results') AS results;
CREATE TABLE 承認 AS SELECT CAST(a.key AS INTEGER) AS i, a.value AS a,
    ifnull(json_type(a.value, '$.選んだもの') NOT IN ('null', 'false') AND a.value ->> '$.選んだもの' IS NOT 0 AND a.value ->> '$.選んだもの' IS NOT '', 0) AS 書いた
  FROM 入, json_each(入.sel, '$.承認') a
  WHERE json_type(入.sel) = 'object' AND json_type(入.sel, '$.承認') = 'array' AND a.type = 'object'
    AND json_type(入.version) = 'text' AND json_type(入.name) = 'text' AND a.value -> '$.一覧の版' IS 入.version AND a.value -> '$.一覧' IS 入.name;
-- 指紋と規則を持たない件が 1 つでもある承認は、前の形
CREATE VIEW 前の形 AS SELECT i FROM 承認 WHERE json_type(a, '$.fix') IS NOT 'array' OR json_type(a, '$.skip') IS NOT 'array'
  UNION SELECT 承認.i FROM 承認, json_each(json_array('$.fix', '$.skip')) l, json_each(承認.a, l.value) x
    WHERE x.type <> 'object' OR NOT ifnull(json_type(x.value, '$.fingerprint') NOT IN ('null', 'false') AND x.value ->> '$.fingerprint' IS NOT 0 AND x.value ->> '$.fingerprint' IS NOT '', 0)
      OR NOT ifnull(json_type(x.value, '$.ruleId') NOT IN ('null', 'false') AND x.value ->> '$.ruleId' IS NOT 0 AND x.value ->> '$.ruleId' IS NOT '', 0);
CREATE TABLE 使う AS SELECT a FROM 承認 WHERE 書いた AND i NOT IN (SELECT i FROM 前の形) ORDER BY i DESC LIMIT 1;
CREATE TABLE 理由 AS SELECT CASE WHEN EXISTS(SELECT 1 FROM 使う) THEN NULL
    WHEN EXISTS(SELECT 1 FROM 承認 WHERE 書いた) THEN '前の形で、直す指摘と直さない指摘の、指紋と規則の番号を持たない'
    WHEN EXISTS(SELECT 1 FROM 承認) THEN '前の HTML が保存した形で、欄「選んだもの」がない'
    ELSE '一覧の名前か一覧の版が、今の一覧 ' || 表示(name) || '(版 ' || substr(version ->> '$', 1, 12) || ')と合わない' END AS why FROM 入;
-- 承認の件(種は fix か skip、o は並びの順)
CREATE TABLE 承認の件 AS SELECT l.value AS 種, CAST(x.key AS INTEGER) AS o, x.value AS x,
    ifnull(json_type(x.value, '$.number') IN ('integer', 'real') AND 整数か(x.value ->> '$.number'), 0) AS 番号あり
  FROM 使う, json_each(json_array('fix', 'skip')) l, json_each(使う.a, '$.' || l.value) x;
CREATE VIEW 一覧の番号 AS SELECT r.value ->> '$.properties.number' AS n FROM 入, json_each(入.results) r;
-- 案と値は、数に直して番号ごとに持つ(同じ番号は後ろの 1 件。欄の並びは、0 以上の整数の番号の小さい順、ほかは出た順)
CREATE VIEW 数の欄 AS SELECT f.value AS 欄, c.o, 表示(c.x -> '$.number') AS k, c.x ->> '$.number' AS n,
    CASE json_type(c.x, '$.' || f.value) WHEN 'null' THEN 0 WHEN 'true' THEN 1 WHEN 'false' THEN 0 ELSE 数(表示(c.x -> ('$.' || f.value))) END AS v
  FROM 承認の件 c, json_each(json_array('plan', 'value')) f WHERE c.種 = 'fix' AND json_type(c.x, '$.' || f.value) IS NOT NULL;
CREATE VIEW 数の組 AS SELECT 欄, json_group_object(k, v ORDER BY iif(n >= 0, 0, 1), iif(n >= 0, n, first)) AS j
  FROM (SELECT 欄, k, n, v, min(o) OVER (PARTITION BY 欄, k) AS first, max(o) OVER (PARTITION BY 欄, k) AS last, o FROM 数の欄) WHERE o = last GROUP BY 欄;
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'chosen', json_object('approval', json((SELECT a FROM 使う)), 'why', why) FROM 理由;
INSERT INTO 出力 SELECT 'ap', CASE WHEN why IS NOT NULL THEN json_object('why', why)
    WHEN EXISTS(SELECT 1 FROM 承認の件 WHERE NOT 番号あり) THEN json_object('why', NULL, 'shaped', json('false'))
    ELSE json_object('why', NULL, 'shaped', json('true'),
      'known', json_object(
        'fix', json((SELECT json_group_array(json(x) ORDER BY o) FROM 承認の件 WHERE 種 = 'fix' AND x ->> '$.number' IN (SELECT n FROM 一覧の番号))),
        'skip', json((SELECT json_group_array(json(x) ORDER BY o) FROM 承認の件 WHERE 種 = 'skip' AND x ->> '$.number' IN (SELECT n FROM 一覧の番号)))),
      'got', json_object(
        'fix', json((SELECT json_group_array(x ->> '$.number' ORDER BY o) FROM 承認の件 WHERE 種 = 'fix')),
        'skip', json((SELECT json_group_array(json_array(x ->> '$.number', 刈る(iif(ifnull(json_type(x, '$.reason'), 'null') = 'null', '', 表示(x -> '$.reason')))) ORDER BY o) FROM 承認の件 WHERE 種 = 'skip')),
        'plans', json(ifnull((SELECT j FROM 数の組 WHERE 欄 = 'plan'), '{}')),
        'values', json(ifnull((SELECT j FROM 数の組 WHERE 欄 = 'value'), '{}')),
        'all', json('false'),
        'useRec', json(iif((SELECT json_type(a, '$.勧める案で') FROM 使う) IS 'true', 'true', 'false')),
        'allPlan', NULL,
        'bad', json('[]'))) END
  FROM 理由, 入 WHERE 入.results IS NOT NULL;
