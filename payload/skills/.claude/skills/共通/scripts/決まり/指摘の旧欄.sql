-- 目的: SARIF 2.1.0 の指摘の一覧の字(text)から、指摘 1 件ごとの旧欄(number、weight、file、line、quote など)の並び(list)と、結果の並び(results)を作り、一覧として使えないときの理由(why)を決める
-- 使い方: 表の手順 {"SQL": "../../共通/scripts/決まり/指摘の旧欄.sql", "渡す": {"text": "<一覧の全文>"}}。出力 found は {why, list, results}。使えないときは {why} だけ
-- 規則の文と行は、結果ではなく tool.driver.rules にあるので、規則の表から引く(同じ id の規則は、後ろの 1 件)。値のない欄は、欄ごと持たない
-- NUL の字を持つ全文は、JSON でないとする(関数に渡すと NUL で字が切れ、末尾に NUL がある全文が読めてしまうので、バイトで調べる)
CREATE TABLE 元 AS SELECT CASE WHEN instr(CAST(中身 ->> '$' AS BLOB), x'00') = 0 THEN 読み解く(中身 ->> '$') END AS j FROM 値 WHERE 名前 = 'text';
CREATE TABLE 規則の行 AS SELECT CAST(x.key AS INTEGER) AS i, x.type AS t, iif(x.type = 'object', x.value, NULL) AS r FROM 元, json_each(元.j, '$.runs[0].tool.driver.rules') x
  WHERE json_type(元.j, '$.runs[0].tool.driver.rules') = 'array';
-- 鍵は、id の種類と値(字の 1 と数の 1 を分ける)。id のない規則は 'undefined'。入れ物の id は、どの結果とも合わない
CREATE VIEW 規則の鍵 AS SELECT i, r, CASE WHEN json_type(r, '$.id') IN ('object', 'array') THEN NULL WHEN json_type(r, '$.id') IN ('true', 'false', 'null') THEN json_type(r, '$.id')
    WHEN json_type(r, '$.id') IS NULL THEN 'undefined' ELSE json_quote(r ->> '$.id') END AS k FROM 規則の行 WHERE t = 'object';
CREATE TABLE 規則 AS SELECT k, r -> '$.fullDescription.text' AS text, r -> '$.properties.rule_line' AS line, r -> '$.properties.重さ' AS weight
  FROM 規則の鍵 WHERE k IS NOT NULL AND i IN (SELECT max(i) FROM 規則の鍵 GROUP BY k);
CREATE TABLE 結果の行 AS SELECT CAST(x.key AS INTEGER) AS i, x.type AS t, iif(x.type = 'object', x.value, NULL) AS res FROM 元, json_each(元.j, '$.runs[0].results') x
  WHERE json_type(元.j, '$.runs[0].results') = 'array';
-- 場所(loc)は、locations が配列で、その 1 件目が空でないときの physicalLocation。region と properties と 画面 は、入れ物のときだけ欄を読む
CREATE TABLE 件1 AS SELECT i, res,
    iif(json_type(res, '$.properties') = 'object', res -> '$.properties', '{}') AS p,
    iif(json_type(res, '$.locations') = 'array' AND ifnull(json_type(res, '$.locations[0]') NOT IN ('null', 'false') AND res ->> '$.locations[0]' IS NOT 0 AND res ->> '$.locations[0]' IS NOT '', 0),
      res -> '$.locations[0].physicalLocation', NULL) AS loc,
    CASE WHEN json_type(res, '$.ruleId') IN ('object', 'array') THEN NULL WHEN json_type(res, '$.ruleId') IN ('true', 'false', 'null') THEN json_type(res, '$.ruleId')
      WHEN json_type(res, '$.ruleId') IS NULL THEN 'undefined' ELSE json_quote(res ->> '$.ruleId') END AS k
  FROM 結果の行 WHERE t = 'object';
CREATE TABLE 件2 AS SELECT *, ifnull(json_type(loc) NOT IN ('null', 'false') AND loc ->> '$' IS NOT 0 AND loc ->> '$' IS NOT '', 0) AS 場所あり FROM 件1;
CREATE TABLE 件 AS SELECT 件2.i, res, p, loc, 場所あり,
    iif(場所あり AND json_type(loc, '$.region') = 'object', loc -> '$.region', '{}') AS region,
    iif(json_type(p, '$.画面') = 'object', p -> '$.画面', '{}') AS s,
    ifnull(json_type(p, '$.画面') NOT IN ('null', 'false') AND p ->> '$.画面' IS NOT 0 AND p ->> '$.画面' IS NOT '', 0) AS 画面あり,
    r.k IS NOT NULL AS 規則あり, r.text, r.line
  FROM 件2 LEFT JOIN 規則 r ON r.k = 件2.k;
-- 一覧として読めない形。規則が fullDescription と properties を持たない、結果が message を持たない、場所が artifactLocation を持たない、のどれか
CREATE VIEW 壊れ AS SELECT 1 FROM 元 WHERE j IS NULL OR json_type(j, '$.runs[0].tool.driver.rules') IS NOT 'array' OR json_type(j, '$.runs[0].results') IS NOT 'array'
  UNION ALL SELECT 1 FROM 規則の行 WHERE t <> 'object' OR ifnull(json_type(r, '$.fullDescription'), 'null') = 'null' OR ifnull(json_type(r, '$.properties'), 'null') = 'null'
  UNION ALL SELECT 1 FROM 結果の行 WHERE t <> 'object' OR ifnull(json_type(res, '$.message'), 'null') = 'null'
  UNION ALL SELECT 1 FROM 件 WHERE 場所あり AND ifnull(json_type(loc, '$.artifactLocation'), 'null') = 'null'
  UNION ALL SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM 元);
CREATE VIEW 行の番号 AS SELECT i,
    ifnull(json_type(region, '$.startLine') IN ('integer', 'real') AND 整数か(region ->> '$.startLine'), 0) AS 始あり,
    ifnull(json_type(region, '$.endLine') IN ('integer', 'real') AND 整数か(region ->> '$.endLine'), 0) AS 終あり FROM 件;
-- 関連する規則の 1 件ごとの欄(idj は id の JSON の字)
CREATE VIEW 関連の元 AS SELECT 件.i, CAST(d.key AS INTEGER) AS ri,
    CASE WHEN d.type IN ('object', 'array') THEN d.value WHEN d.type IN ('true', 'false', 'null') THEN d.type ELSE json_quote(d.atom) END AS idj,
    CASE WHEN d.type IN ('object', 'array') THEN NULL WHEN d.type IN ('true', 'false', 'null') THEN d.type ELSE json_quote(d.atom) END AS k
  FROM 件, json_each(件.p, '$.related_rules') d WHERE json_type(件.p, '$.related_rules') = 'array';
CREATE VIEW 関連の欄(i, ri, o, k, v) AS
  SELECT a.i, a.ri, 1, 'rule_id', a.idj FROM 関連の元 a
  UNION ALL SELECT a.i, a.ri, 2, 'rule_line', iif(r.k IS NULL, '0', r.line) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k
  UNION ALL SELECT a.i, a.ri, 3, 'rule_viewpoint', json_quote(表示(a.idj) || ': ' || iif(r.k IS NULL, '', 表示(r.text))) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k
  UNION ALL SELECT a.i, a.ri, 4, 'rule_quote', iif(r.k IS NULL, '""', r.text) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k
  UNION ALL SELECT a.i, a.ri, 5, 'weight', iif(r.k IS NULL, '""', r.weight) FROM 関連の元 a LEFT JOIN 規則 r ON r.k = a.k;
CREATE VIEW 関連 AS SELECT i, json_group_array(json(x) ORDER BY ri) AS x FROM (SELECT i, ri, json_group_object(k, json(v) ORDER BY o) AS x FROM 関連の欄 WHERE v IS NOT NULL GROUP BY i, ri) GROUP BY i;
-- 指紋は、作り方ごとの 3 つの名前のうち、欄がある最初の 1 つ
CREATE VIEW 指紋の値 AS SELECT i, CASE WHEN json_type(res, '$.partialFingerprints') IS NOT 'object' THEN NULL
    WHEN json_type(res, '$.partialFingerprints."fileQuote/v1"') IS NOT NULL THEN '$.partialFingerprints."fileQuote/v1"'
    WHEN json_type(res, '$.partialFingerprints."screenPlace/v1"') IS NOT NULL THEN '$.partialFingerprints."screenPlace/v1"'
    WHEN json_type(res, '$.partialFingerprints."fileLine/v1"') IS NOT NULL THEN '$.partialFingerprints."fileLine/v1"' END AS 道 FROM 件;
CREATE VIEW 欄(i, o, k, v) AS
  SELECT i, 1, 'number', p -> '$.number' FROM 件
  UNION ALL SELECT i, 2, 'weight', p -> '$.重さ' FROM 件
  UNION ALL SELECT i, 3, 'file', iif(場所あり, loc -> '$.artifactLocation.uri', '""') FROM 件
  UNION ALL SELECT 件.i, 4, 'line', iif(始あり, region -> '$.startLine', '0') FROM 件 JOIN 行の番号 n ON n.i = 件.i
  UNION ALL SELECT 件.i, 5, 'line_end', CASE WHEN 終あり THEN region -> '$.endLine' WHEN 始あり THEN region -> '$.startLine' ELSE '0' END FROM 件 JOIN 行の番号 n ON n.i = 件.i
  UNION ALL SELECT i, 6, 'quote', iif(ifnull(json_type(region, '$.snippet') NOT IN ('null', 'false') AND region ->> '$.snippet' IS NOT 0 AND region ->> '$.snippet' IS NOT '', 0), region -> '$.snippet.text', '""') FROM 件
  UNION ALL SELECT i, 7, 'occurrence', p -> '$.occurrence' FROM 件
  UNION ALL SELECT i, 8, 'rule_id', res -> '$.ruleId' FROM 件
  UNION ALL SELECT i, 9, 'rule_viewpoint', json_quote(表示(res -> '$.ruleId') || ': ' || iif(規則あり, 表示(text), '')) FROM 件
  UNION ALL SELECT i, 10, 'rule_quote', iif(規則あり, text, '""') FROM 件
  UNION ALL SELECT i, 11, 'rule_line', iif(規則あり, line, '0') FROM 件
  UNION ALL SELECT i, 12, 'problem', res -> '$.message.text' FROM 件
  UNION ALL SELECT i, 13, 'fix_before', iif(json_type(p, '$.fix_before') IS 'text', p -> '$.fix_before', '""') FROM 件
  UNION ALL SELECT i, 14, 'fix_after', p -> '$.fix_after' FROM 件
  UNION ALL SELECT i, 15, 'fix_reason', p -> '$.fix_reason' FROM 件
  UNION ALL SELECT i, 16, 'decision_needed', iif(json_type(p, '$.decision_needed') IS 'true', 'true', 'false') FROM 件
  UNION ALL SELECT i, 17, 'kind', p -> '$.kind' FROM 件
  UNION ALL SELECT i, 18, 'other_changes', iif(json_type(p, '$.other_changes') IS 'array', p -> '$.other_changes', '[]') FROM 件
  UNION ALL SELECT i, 19, 'after_look', ifnull(p -> '$.after_look', '""') FROM 件
  UNION ALL SELECT i, 20, 'split', iif(ifnull(json_type(p, '$.照合する人で分かれた') NOT IN ('null', 'false') AND p ->> '$.照合する人で分かれた' IS NOT 0 AND p ->> '$.照合する人で分かれた' IS NOT '', 0), 'true', 'false') FROM 件
  UNION ALL SELECT i, 21, 'insert_after', iif(json_type(p, '$.insert_after') IS 'text', p -> '$.insert_after', '""') FROM 件
  UNION ALL SELECT 件.i, 22, 'fingerprint', iif(ifnull(json_type(res, f.道) NOT IN ('null', 'false') AND res ->> f.道 IS NOT 0 AND res ->> f.道 IS NOT '', 0), res -> f.道, '""') FROM 件 JOIN 指紋の値 f ON f.i = 件.i
  UNION ALL SELECT i, 23, 'status', json_quote(CASE WHEN p ->> '$.直さない記録との照合' IS '別の決まりの指摘' AND json_type(p, '$.直さない記録との照合') = 'text' THEN '直さないと決めた箇所への、別の決まりの指摘'
    WHEN p ->> '$.前の回との比較' IS 'なくなった' AND json_type(p, '$.前の回との比較') = 'text' THEN 'なくなった'
    WHEN p ->> '$.直さない記録との照合' IS '直さないと決めた' AND json_type(p, '$.直さない記録との照合') = 'text' THEN '直さないと決めた' ELSE '' END) FROM 件
  UNION ALL SELECT i, 24, 'needs_value', iif(ifnull(json_type(p, '$.値が要る') NOT IN ('null', 'false') AND p ->> '$.値が要る' IS NOT 0 AND p ->> '$.値が要る' IS NOT '', 0), p -> '$.値が要る', 'null') FROM 件
  UNION ALL SELECT i, 25, 'limit_basis', iif(json_type(p, '$.上限の根拠') IS 'array', p -> '$.上限の根拠', '[]') FROM 件
  UNION ALL SELECT 件.i, 26, 'related_rules', ifnull(r.x, '[]') FROM 件 LEFT JOIN 関連 r ON r.i = 件.i WHERE json_type(p, '$.related_rules') = 'array'
  UNION ALL SELECT i, 27, 'url', s -> '$.url' FROM 件 WHERE 画面あり
  UNION ALL SELECT i, 28, 'width', s -> '$.width' FROM 件 WHERE 画面あり
  UNION ALL SELECT i, 29, 'file_guessed', iif(json_type(s, '$.file_guessed') IS 'true', 'true', 'false') FROM 件 WHERE 画面あり
  UNION ALL SELECT i, 30, 'selector', s -> '$.selector' FROM 件 WHERE 画面あり AND ifnull(json_type(s, '$.selector') NOT IN ('null', 'false') AND s ->> '$.selector' IS NOT 0 AND s ->> '$.selector' IS NOT '', 0)
  UNION ALL SELECT i, 31, 'photo_area', s -> '$.photo_area' FROM 件 WHERE 画面あり AND ifnull(json_type(s, '$.photo_area') NOT IN ('null', 'false') AND s ->> '$.photo_area' IS NOT 0 AND s ->> '$.photo_area' IS NOT '', 0);
CREATE TABLE 旧欄 AS SELECT i, json_group_object(k, json(v) ORDER BY o) AS x FROM 欄 WHERE v IS NOT NULL AND NOT EXISTS(SELECT 1 FROM 壊れ) GROUP BY i;
-- 番号は、すべての指摘が整数で持つ
CREATE VIEW 番号なし AS SELECT 1 FROM 件 WHERE NOT ifnull(json_type(p, '$.number') IN ('integer', 'real') AND 整数か(p ->> '$.number'), 0);
CREATE TABLE 出力(名前 TEXT, 値 TEXT);
INSERT INTO 出力 SELECT 'found', CASE WHEN EXISTS(SELECT 1 FROM 壊れ) THEN json_object('why', 'json が SARIF の指摘の一覧でない')
  WHEN EXISTS(SELECT 1 FROM 番号なし) THEN json_object('why', 'json が番号を持つ指摘の一覧でない')
  ELSE json_object('why', NULL, 'list', json((SELECT json_group_array(json(x) ORDER BY i) FROM 旧欄)), 'results', json((SELECT j -> '$.runs[0].results' FROM 元))) END;
