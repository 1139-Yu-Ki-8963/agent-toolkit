-- 記録.json(単位が「全体」か「ファイル」)と、その 1 節(単位が「節」)の合否。「ファイル」は、欄の外の欄と工程の値と、形(references/記録.schema.json)も確かめる。何も書かない
-- 使い方: node ../共通/scripts/shared/書き出す.mjs shared/記録.sql 元=<記録.json> 単位:=ファイル。終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)
-- JavaScript からは、test-cases.mjs の validateRecord と validateRecordSection が、出す物の「行」(外れの文の配列)を受け取る
CREATE TABLE d AS SELECT json_object('v', json(中身)) AS j FROM ファイル WHERE 名前 = '元';
CREATE TABLE 語 AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '単位') AS 単位, (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS 道, (SELECT 値 FROM 値 WHERE 名前 = 'スキルのフォルダ') AS スキル;
CREATE TABLE 定 AS SELECT '{"節の名":"節","スキル":"スキル","欄":["スキル","手順ごとの時刻","実行したコマンド","判定","手順書で進められなかった点"],"空にしない表":["手順ごとの時刻","実行したコマンド"],
  "表":{"手順ごとの時刻":["段","始めた時刻","終えた時刻"],"実行したコマンド":["時刻","コマンド","サンドボックスの中か外か","終了コード"],"判定":["ID","判定者ごとの答え","多数の答え"],"手順書で進められなかった点":["段","起きたこと","どう進めたか"]}}' AS j;
CREATE VIEW 全体 AS SELECT 単位 <> '節' AS y FROM 語;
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
-- 工程を持たない準備の記録(info/記録.json)のために、記録だけは工程「なし」を許す
CREATE TABLE 頭の欄 AS SELECT x.id AS n, x.key AS k, x.type, d.j -> x.fullkey AS 字, x.value AS v FROM d, 語, json_each(d.j, '$.v') x WHERE 単位 = 'ファイル' AND json_type(d.j, '$.v') = 'object';
INSERT INTO 外れ SELECT 1e9, key, 0, 0, 0, value || ': 欄がない' FROM d, 語, json_each('["工程","節"]') WHERE 単位 = 'ファイル' AND json_type(d.j, '$.v') = 'object' AND value NOT IN (SELECT k FROM 頭の欄);
INSERT INTO 外れ SELECT 1e9, 2, n, 0, 0, k || ': 決まった欄の外の欄' FROM 頭の欄 WHERE k NOT IN ('工程', '節');
INSERT INTO 外れ SELECT 1e9, 3, 0, 0, 0, '工程: 決まった値(単体、結合、総合、なし)の外: ' || 字 FROM 頭の欄 WHERE k = '工程' AND (type <> 'text' OR v NOT IN ('単体', '結合', '総合', 'なし'));
INSERT INTO 外れ SELECT 2e9, x.key, 0, 0, 0, x.value FROM 語, json_each(CASE WHEN 単位 = 'ファイル' AND 道 IS NOT NULL AND EXISTS (SELECT 1 FROM d) AND NOT EXISTS (SELECT 1 FROM 外れ) THEN 形の外れ(スキル || '/references/記録.schema.json', 道) -> '$.lines' ELSE '[]' END) x;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が、元=<記録.json のパス> 単位:=<全体、節、ファイルのどれか> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM 語 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR ifnull(単位, '') NOT IN ('全体', '節', 'ファイル') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り' UNION ALL SELECT 1 FROM d)
  UNION ALL SELECT '元', 道 || ' を JSON として読めない(' || (SELECT 値 FROM 値 WHERE 名前 = '元の誤り') || ')', 'パスと、JSON の書き方を確かめて、もう一度実行する', 1 FROM 語 WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り')
  UNION ALL SELECT '元', '記録の形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY s, a, b, c, e), '上の行の箇所を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || 道) FROM 語 UNION ALL SELECT '行', (SELECT json_group_array(文 ORDER BY s, a, b, c, e) FROM 外れ);
CREATE TABLE 要る入力(名前 TEXT);
