-- 直し方の案の上限の値を、値の定義の根拠で確かめ、根拠のない値を {値} にする。入力: 件([{before, options: [{after, others: [{file, before, after}], evidence, …}], limit}])、値「project」
-- 出す物「結果」は、件の順の {items, needs, 穴, basis, conflicts} の並び。穴 は、上限の位置に {値} がある案が残るか。needs は、人が数を 1 つ決めれば埋まるときに「値」、ほかの空きがあるときに「手」、ないときに null
-- 先に: 上限の差.sql
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('件');
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
CREATE TABLE 件 AS SELECT x.key AS g, ifnull(x.value ->> '$.before', '') AS b, ifnull(x.value ->> '$.limit', 0) AS 限 FROM ファイル, json_each(中身) x WHERE 名前 = '件';
-- 段 0 は書かれたままの案、段 1 は根拠のない値を {値} にした案
CREATE TABLE 案(段, g, o, x TEXT, PRIMARY KEY (段, g, o));
CREATE VIEW 案の対 AS SELECT 段, g, o, 0 AS q, b, ifnull(x ->> '$.after', '') AS a FROM 案 JOIN 件 USING (g)
  UNION ALL SELECT 段, g, o, y.key + 1, ifnull(y.value ->> '$.before', ''), ifnull(y.value ->> '$.after', '') FROM 案, json_each(x, '$.others') y;
CREATE TRIGGER 案を読む AFTER INSERT ON 案 BEGIN
  INSERT INTO 上限の対 SELECT json_array(段, g, o, q), b, a FROM 案の対 WHERE 段 = NEW.段 AND g = NEW.g AND o = NEW.o;
END;
INSERT INTO 案 SELECT 0, x.key, o.key, o.value FROM ファイル, json_each(中身) x, json_each(x.value, '$.options') o WHERE 名前 = '件';
CREATE VIEW 増 AS SELECT p ->> 0 AS 段, p ->> 1 AS g, p ->> 2 AS o, p ->> 3 AS q, at, i, name, value FROM 増えた上限;
CREATE TABLE 増0 AS SELECT *, row_number() OVER (PARTITION BY g, o ORDER BY q, at, i) AS 順 FROM 増 WHERE 段 = 0;
CREATE TABLE 証(段, g, o, k, e TEXT);
INSERT INTO 証 SELECT 0, g, o, e.key, e.value FROM 案, json_each(x, '$.evidence') e;
INSERT OR IGNORE INTO 根拠の確かめ(e, v, project) SELECT 証.e, 増0.value, (SELECT 値 FROM 値 WHERE 名前 = 'project') FROM 増0 JOIN 証 USING (g, o);
CREATE TABLE 確か0 AS SELECT DISTINCT g, o, value FROM 増0 JOIN 証 USING (g, o) JOIN 根拠の確かめ c ON c.e = 証.e AND c.v = value AND c.理由 IS NULL;
-- 案どうしで根拠のある値が違う名前は、どの値も決めない
CREATE TABLE 名の値 AS SELECT g, name, value, min(o) AS 初, max(o) AS 終, min(順) AS 順 FROM (SELECT g, o, name, min(value) AS value, min(順) AS 順 FROM 増0 GROUP BY g, o, name HAVING count(*) = 1) JOIN 確か0 USING (g, o, value) GROUP BY g, name, value;
CREATE TABLE 食い違い AS SELECT g, name, min(初 * 100000 + 順) AS 順 FROM 名の値 GROUP BY g, name HAVING count(*) > 1;
-- 前の置き換えで後ろの位置がずれないように、位置の大きい順に {値} にする
CREATE TABLE 空ける AS SELECT g, o, q, at, value, row_number() OVER (PARTITION BY g, o, q ORDER BY at DESC, i) AS 番 FROM 増0 WHERE value <> '{値}' AND (EXISTS (SELECT 1 FROM 食い違い c WHERE c.g = 増0.g AND c.name = 増0.name) OR NOT EXISTS (SELECT 1 FROM 確か0 k WHERE k.g = 増0.g AND k.o = 増0.o AND k.value = 増0.value));
CREATE TABLE 空けた文 AS WITH RECURSIVE r(g, o, q, 番, a) AS (SELECT g, o, q, 0, a FROM 案の対 WHERE 段 = 0
  UNION ALL SELECT r.g, r.o, r.q, h.番, substr(a, 1, at) || '{値}' || substr(a, at + length(value) + 1) FROM r JOIN 空ける h ON h.g = r.g AND h.o = r.o AND h.q = r.q AND h.番 = r.番 + 1)
  SELECT g, o, q, a FROM r WHERE NOT EXISTS (SELECT 1 FROM 空ける h WHERE h.g = r.g AND h.o = r.o AND h.q = r.q AND h.番 > r.番);
INSERT INTO 案 SELECT 1, g, o, json_set(x, '$.after', (SELECT a FROM 空けた文 t WHERE t.g = 案.g AND t.o = 案.o AND q = 0),
    '$.others', json((SELECT json_group_array(json(json_set(y.value, '$.after', (SELECT a FROM 空けた文 t WHERE t.g = 案.g AND t.o = 案.o AND q = y.key + 1))) ORDER BY y.key) FROM json_each(x, '$.others') y)),
    '$.replaced', json((SELECT json_group_array(value ORDER BY 段, q, 番) FROM (SELECT 0 AS 段, 0 AS q, key AS 番, value FROM json_each(x, '$.replaced') UNION ALL SELECT 1, q, 番, value FROM 空ける h WHERE h.g = 案.g AND h.o = 案.o)))) FROM 案 WHERE 段 = 0;
CREATE TABLE 増1 AS SELECT * FROM 増 WHERE 段 = 1;
-- 読めない: 直す前の文にない日本語の名前の波括弧が残るか({画面名} のような置き字だけを拾い、${…} の式を除く)、上限でない位置に {値} が増える案
CREATE TABLE 案の様 AS SELECT g, o, 限, (SELECT count(*) FROM 増1 z WHERE z.g = 案.g AND z.o = 案.o) AS 増, (SELECT count(*) FROM 増1 z WHERE z.g = 案.g AND z.o = 案.o AND value = '{値}') AS 空, (SELECT min(name) FROM 増1 z WHERE z.g = 案.g AND z.o = 案.o AND value = '{値}') AS 空の名,
  EXISTS (SELECT 1 FROM 案の対 t WHERE t.段 = 1 AND t.g = 案.g AND t.o = 案.o AND (
    (length(a) - length(replace(a, '{値}', '')) - length(b) + length(replace(b, '{値}', ''))) / 3 > (SELECT count(*) FROM 増1 z WHERE z.g = t.g AND z.o = t.o AND z.q = t.q AND value = '{値}')
    OR EXISTS (SELECT 1 FROM json_each(分ける(a, '((?<!\$)\{[\p{L}\p{N}_]*[ぁ-んァ-ヶ一-龠々][\p{L}\p{N}_ー々]*\})')) n WHERE n.key % 2 = 1 AND n.value <> '{値}' AND instr(b, n.value) = 0))) AS 読めない,
  json_array(そろえ(x ->> '$.after'), json((SELECT json_group_array(json_array(y.value -> '$.file', そろえ(y.value ->> '$.before'), そろえ(y.value ->> '$.after')) ORDER BY y.key) FROM json_each(x, '$.others') y))) AS 鍵
  FROM 案 JOIN 件 USING (g) WHERE 段 = 1;
-- 空きのある案があるときは、値の決まった案、上限の規則なら空きのある案、ほかは空きのない案の順に、ある方だけを残す
CREATE TABLE 残1 AS SELECT *, row_number() OVER (PARTITION BY g, 鍵 ORDER BY o) AS 重, min(o) OVER (PARTITION BY g, 鍵) AS 代 FROM (SELECT *, max(空 > 0) OVER w AS 空あり, max(増 > 0 AND 空 = 0) OVER w AS 決まり, max(空 = 0) OVER w AS 空なし FROM 案の様 WINDOW w AS (PARTITION BY g))
  WHERE CASE WHEN NOT 空あり THEN 1 WHEN 決まり THEN 増 > 0 AND 空 = 0 WHEN 限 THEN 空 > 0 WHEN 空なし THEN 空 = 0 ELSE 1 END;
CREATE TABLE 残2 AS SELECT * FROM (SELECT *, max(NOT 読めない AND (NOT 限 OR 増 > 0)) OVER (PARTITION BY g) AS 読める FROM 残1 WHERE 重 = 1) WHERE NOT (読める AND 読めない);
-- 同じ案は、根拠を合わせて 1 つにする
INSERT INTO 証 SELECT 1, r.g, r.代, r.o * 100000 + k, e FROM 残1 r JOIN 証 USING (g, o) WHERE 段 = 0;
INSERT OR IGNORE INTO 根拠の確かめ(e, v, project) SELECT e, value, (SELECT 値 FROM 値 WHERE 名前 = 'project') FROM 増1 JOIN 証 ON 証.段 = 1 AND 証.g = 増1.g AND 証.o = 増1.o WHERE value <> '{値}';
CREATE TABLE 元の値 AS SELECT z.g, json_object('file', e ->> '$.file', 'line', e ->> '$.line', 'quote', e ->> '$.quote') AS j, min(printf('%08d%08d%08d%08d%012d', z.o, z.q, z.at, z.i, k)) AS 順 FROM 残2 JOIN 増1 z USING (g, o) JOIN 証 ON 証.段 = 1 AND 証.g = z.g AND 証.o = z.o JOIN 根拠の確かめ c USING (e) WHERE c.v = z.value AND c.理由 IS NULL AND z.value <> '{値}' GROUP BY z.g, j;
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', json_group_array(json_object(
  'items', json((SELECT json_group_array(json(iif((SELECT count(*) FROM 残1 d WHERE d.g = r.g AND d.代 = r.o) > 1, json_set(x, '$.evidence', json((SELECT json_group_array(json(e) ORDER BY k) FROM 証 WHERE 証.段 = 1 AND 証.g = r.g AND 証.o = r.o))), x)) ORDER BY r.o) FROM 残2 r JOIN 案 ON 案.段 = 1 AND 案.g = r.g AND 案.o = r.o WHERE r.g = 件.g)),
  'needs', (SELECT CASE WHEN max(読めない) THEN '手' WHEN max(空 > 0) THEN iif(min(空 = 1 AND ifnull(空の名, '') IN ('maxlength', 'minlength')), '値', '手') END FROM 残2 r WHERE r.g = 件.g),
  '穴', json(iif((SELECT max(空) FROM 残2 r WHERE r.g = 件.g) > 0, 'true', 'false')),
  'basis', json((SELECT json_group_array(json(j) ORDER BY 順) FROM 元の値 m WHERE m.g = 件.g)),
  'conflicts', json((SELECT json_group_array(json_object('name', name, 'evidence', json((SELECT json_group_array(json(証.e) ORDER BY v.初, v.順, 証.k) FROM 名の値 v JOIN 証 ON 証.段 = 0 AND 証.g = v.g AND 証.o = v.終 JOIN 根拠の確かめ c ON c.e = 証.e AND c.v = v.value AND c.理由 IS NULL WHERE v.g = f.g AND v.name = f.name))) ORDER BY 順) FROM 食い違い f WHERE f.g = 件.g))) ORDER BY g) FROM 件;
