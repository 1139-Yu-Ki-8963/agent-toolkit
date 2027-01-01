-- 記録.json と、その 1 節の形の合否。test-cases.mjs の validateRecord と validateRecordSection が読む
-- 入力は 中身({ v: 確かめる値 })と 定数(単位が「全体」か「節」か、節の欄、表と列)。外れの 1 行は列「場所」の文
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE TABLE 定 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '定数';
CREATE VIEW 全体 AS SELECT 定.j ->> '$."単位"' = '全体' AS y FROM 定;
CREATE TABLE 外れ(s INTEGER, a INTEGER, b INTEGER, c INTEGER, e INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, 0, '記録がオブジェクトでない' FROM d, 全体 WHERE y AND json_type(d.j, '$.v') IS NOT 'object';
INSERT INTO 外れ SELECT 0, 0, 0, 0, 0, (定.j ->> '$."節の名"') || ': 配列でない' FROM d, 定, 全体 WHERE y AND json_type(d.j, '$.v') IS 'object' AND json_type(d.j, '$.v."' || (定.j ->> '$."節の名"') || '"') IS NOT 'array';
-- 節。頭は、外れの文の前に付ける場所
CREATE TABLE 節 AS
  SELECT x.key AS s, (定.j ->> '$."節の名"') || '[' || x.key || '].' AS 頭, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, 定, 全体, json_each(CASE WHEN json_type(d.j, '$.v."' || (定.j ->> '$."節の名"') || '"') = 'array' THEN d.j -> ('$.v."' || (定.j ->> '$."節の名"') || '"') ELSE '[]' END) x WHERE y
  UNION ALL SELECT 0, '', json_type(d.j, '$.v') IS 'object', CASE WHEN json_type(d.j, '$.v') IS 'object' THEN d.j -> '$.v' ELSE '{}' END FROM d, 全体 WHERE NOT y;
INSERT INTO 外れ SELECT s, 0, 0, 0, 0, 頭 || '節がオブジェクトでない' FROM 節 WHERE NOT 組;
CREATE TABLE 欄 AS SELECT 節.s, x.key AS k, x.type, x.value AS v FROM 節, json_each(節.o) x;
CREATE INDEX 欄の索引 ON 欄(s, k);
CREATE TABLE 決 AS SELECT x.key AS n, x.value AS 名 FROM 定, json_each(定.j, '$."欄"') x;
INSERT INTO 外れ SELECT s, 1, n, 0, 0, 頭 || 名 || ': 欄がない' FROM 節, 決 WHERE 組 AND NOT EXISTS (SELECT 1 FROM 欄 WHERE 欄.s = 節.s AND k = 名);
INSERT INTO 外れ SELECT 節.s, 2, 欄.rowid, 0, 0, 頭 || k || ': 決まった欄の外の欄' FROM 節 JOIN 欄 ON 欄.s = 節.s WHERE k NOT IN (SELECT 名 FROM 決);
INSERT INTO 外れ SELECT 節.s, 3, 0, 0, 0, 頭 || k || ': 空の値' FROM 節 JOIN 欄 ON 欄.s = 節.s, 定 WHERE k = 定.j ->> '$."スキル"' AND CASE WHEN type = 'text' THEN 空か(v) ELSE 1 END;
CREATE TABLE 表 AS SELECT x.id AS t, x.key AS 名, x.value AS 列 FROM 定, json_each(定.j, '$."表"') x;
INSERT INTO 外れ SELECT 節.s, 4, t, 0, 0, 頭 || 名 || ': 配列でない' FROM 節 JOIN 欄 ON 欄.s = 節.s JOIN 表 ON 名 = k WHERE type <> 'array';
CREATE TABLE 行 AS SELECT 節.s, 表.t, 表.名, 表.列, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM 節 JOIN 欄 ON 欄.s = 節.s JOIN 表 ON 名 = k, json_each(CASE WHEN 欄.type = 'array' THEN 欄.v ELSE '[]' END) x;
INSERT INTO 外れ SELECT s, 4, t, i, 0, 頭 || 名 || '[' || i || ']: オブジェクトでない' FROM 行 JOIN 節 USING (s) WHERE NOT 行.組;
INSERT INTO 外れ SELECT s, 4, t, i, 1 + c.key, 頭 || 名 || '[' || i || '].' || c.value || ': 空の値か文字列でない' FROM 行 JOIN 節 USING (s), json_each(行.列) c
  WHERE 行.組 AND NOT EXISTS (SELECT 1 FROM json_each(行.o) x WHERE x.key = c.value AND x.type = 'text' AND NOT 空か(x.value));
INSERT INTO 外れ SELECT s, 4, t, i, 1000 + x.id, 頭 || 名 || '[' || i || '].' || x.key || ': 決まった欄の外の欄' FROM 行 JOIN 節 USING (s), json_each(行.o) x
  WHERE 行.組 AND x.key NOT IN (SELECT value FROM json_each(行.列));
INSERT INTO 外れ SELECT 節.s, 5, m.key, 0, 0, 頭 || m.value || ': 空の配列' FROM 定, json_each(定.j, '$."空にしない表"') m, 節 JOIN 欄 ON 欄.s = 節.s
  WHERE 欄.k = m.value AND 欄.type = 'array' AND json_array_length(欄.v) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 文, '', '', 1 FROM 外れ ORDER BY s, a, b, c, e;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身'), ('定数');
