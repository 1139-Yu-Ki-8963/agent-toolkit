-- 選ぶ画面の返事の外れ(直さない理由、値、案の番号、一覧にない番号)を決める。parse-reply.js の parseAnswer が、judgeSync で動かす
-- 返事(中身)は {items, fix: [{n, 字, 頼んだ(番号を書いて頼んだか)}], skip: [{n, 字, 理由}], 値: {番号の字: 値}, 案: {番号の字: 値がある番号の案}, 案の組: [{番号, 案, 直す}], 先の外れ(読み取りで出た外れの数)}
-- 出す物の bad は足す外れの文の並び、unknown は一覧にない番号の並び
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 返 AS SELECT 中身 AS f FROM ファイル WHERE 名前 = '返事';
-- 同じ番号の指摘が 2 件あるときは、後の 1 件を引く
CREATE TABLE 指摘 AS SELECT number, needs_value, decision_needed, options, max(k) AS k FROM (
  SELECT e.key AS k, e.value ->> '$.number' AS number, e.value ->> '$.needs_value' AS needs_value, json_type(e.value, '$.decision_needed') = 'true' AS decision_needed, e.value ->> '$.options' AS options FROM 返, json_each(f, '$.items') e) GROUP BY number;
CREATE INDEX i_指摘 ON 指摘(number);
CREATE VIEW 直す(i, n, 字, 頼んだ) AS SELECT e.key, e.value ->> '$.n', e.value ->> '$."字"', e.value ->> '$."頼んだ"' FROM 返, json_each(f, '$.fix') e;
CREATE VIEW 直さない(i, n, 字, 理由) AS SELECT e.key, e.value ->> '$.n', e.value ->> '$."字"', e.value ->> '$."理由"' FROM 返, json_each(f, '$.skip') e;
CREATE TABLE 値の表 AS SELECT e.key AS 字, e.value AS v FROM 返, json_each(f, '$."値"') e;
CREATE TABLE 案の表 AS SELECT e.key AS 字 FROM 返, json_each(f, '$."案"') e;
CREATE TABLE 先(段, i, 文);
INSERT INTO 先 SELECT 1, i, 字 || ' は直さない理由が要る(「' || 字 || ' は直さない(理由)」の形)' FROM 直さない WHERE 理由 = '';
INSERT INTO 先 SELECT 2, x.i, CASE
  WHEN p.needs_value = '手' AND x.頼んだ THEN x.字 || ' は、値の決まらない箇所を手で直す指摘なので、番号で頼めない'
  WHEN p.needs_value = '値' AND v.字 IS NULL THEN x.字 || ' は値が要る指摘なので、「' || x.字 || ' は (値) で直して」の形で値を添える'
  WHEN ifnull(p.needs_value, '') = '' AND v.字 IS NOT NULL THEN x.字 || ' は値が要らない指摘なので、値を指定できない'
  WHEN v.v < 1 THEN x.字 || ' の値は 1 以上の整数にする' END AS 文
  FROM 直す x JOIN 指摘 p ON p.number = x.n LEFT JOIN 値の表 v ON v.字 = x.字;
DELETE FROM 先 WHERE 文 IS NULL;
INSERT INTO 先 SELECT 3, 0, '直す指摘がない。値が要る指摘は「' || n || ' は (値) で直して」の形で値を添える'
  FROM 返, (SELECT e.value ->> '$.number' AS n FROM 返, json_each(f, '$.items') e WHERE e.value ->> '$.needs_value' = '値' ORDER BY e.key LIMIT 1)
  WHERE json_array_length(f, '$.fix') = 0 AND json_array_length(f, '$.skip') = 0 AND f ->> '$."先の外れ"' = 0 AND NOT EXISTS (SELECT 1 FROM 先);
INSERT INTO 先 SELECT 4, x.i, x.字 || ' は、決めてもらう指摘なので、案の番号か「勧める案で」が要る'
  FROM 直す x JOIN 指摘 p ON p.number = x.n WHERE p.decision_needed AND x.字 NOT IN (SELECT 字 FROM 案の表);
CREATE VIEW 案の組(i, n, 字, 案, 直す) AS SELECT e.key, e.value ->> '$.n', e.value ->> '$."番号"', e.value ->> '$."案"', e.value ->> '$."直す"' FROM 返, json_each(f, '$."案の組"') e;
INSERT INTO 先 SELECT 5, a.i, a.字 || ' は案 ' || a.案 FROM 案の組 a JOIN 指摘 p ON p.number = a.n
  WHERE a.直す AND (ifnull(p.decision_needed, 0) = 0 OR CAST(a.案 AS REAL) < 1 OR CAST(a.案 AS REAL) > p.options);
CREATE VIEW 番号(n) AS SELECT n FROM 直す UNION SELECT n FROM 直さない UNION SELECT n FROM 案の組;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT 'bad', json_group_array(文 ORDER BY 段, i) FROM 先
  UNION ALL SELECT 'unknown', json_group_array(n ORDER BY n) FROM 番号 WHERE n NOT IN (SELECT number FROM 指摘);
