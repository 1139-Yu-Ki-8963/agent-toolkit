-- 仕分け.json の合否。使い方: node ../共通/scripts/shared/書き出す.mjs shared/仕分け.sql 元=<仕分け.json>。何も書かない。終了は 0(問題なし)、1(外れがあるか、JSON を読めない)、2(引数の誤り)。e2e-facts.mjs は、出す物の「行」(外れの文の配列)を読む
CREATE TABLE 定 AS SELECT '行' AS 行, '{"列":["ID","落ちた実行","分類","原因","4 点の点検","判定(はいの数/人数)","根拠","直したファイル","直したか","変える前の確かめる文","変えた後の確かめる文"]}' AS j;
CREATE TABLE 全 AS SELECT 中身 AS j, json_type(中身) AS t FROM ファイル WHERE 名前 = '元';
CREATE TABLE 頭 AS SELECT e.key AS k, e.type AS t, e.value AS v, 全.j -> e.fullkey AS 字 FROM 全, json_each(CASE WHEN 全.t = 'object' THEN 全.j ELSE '{}' END) e;
CREATE TABLE 行 AS SELECT x.key AS i, x.type AS t, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS r FROM 頭, 定, json_each(CASE WHEN 頭.t = 'array' THEN 頭.v ELSE '[]' END) x WHERE 頭.k = 定.行;
CREATE TABLE 欄 AS SELECT 行.i, e.key AS k, e.type AS t, e.value AS v, 行.r -> e.fullkey AS 字 FROM 行, json_each(行.r) e;
CREATE TABLE 列 AS SELECT c.key AS o, c.value AS c FROM 定, json_each(定.j, '$.列') c;
CREATE VIEW 種類 AS SELECT c.key AS o, c.value AS v, c.key < 3 AS 直す FROM json_each('["コードの誤り","準備の不足","時々落ちる","アプリの不具合","保留(テストケースの修正の提案)","保留(設計書への質問)"]') c;
CREATE VIEW 段 AS SELECT value AS v FROM json_each('["単体","結合","総合"]');
CREATE VIEW 外れ(a, i, b, c, 文) AS
  SELECT 0, 0, 0, 0, '仕分けがオブジェクトでない' FROM 全 WHERE t <> 'object'
  UNION ALL SELECT 1, 0, n.o, 0, n.k || ': 欄がない' FROM 全, (SELECT 0 AS o, '工程' AS k UNION ALL SELECT 1, 行 FROM 定) n WHERE 全.t = 'object' AND n.k NOT IN (SELECT k FROM 頭)
  UNION ALL SELECT 2, 0, 頭.rowid, 0, k || ': 決まった欄の外の欄' FROM 頭, 定 WHERE k <> '工程' AND k <> 定.行
  UNION ALL SELECT 3, 0, 0, 0, '工程: 決まった値(単体、結合、総合)の外: ' || 字 FROM 頭 WHERE k = '工程' AND (t <> 'text' OR v NOT IN (SELECT v FROM 段))
  UNION ALL SELECT 4, 0, 0, 0, k || ': 配列でない' FROM 頭, 定 WHERE k = 定.行 AND t <> 'array'
  UNION ALL SELECT 5, i, x, y, 定.行 || '[' || i || ']' || 文 FROM 定, (
    SELECT i, 0 AS x, 0 AS y, ': オブジェクトでない' AS 文 FROM 行 WHERE t <> 'object'
    UNION ALL SELECT 行.i, 1, 列.o, '.' || 列.c || ': 欄がない' FROM 行, 列 WHERE 行.t = 'object' AND NOT EXISTS (SELECT 1 FROM 欄 f WHERE f.i = 行.i AND f.k = 列.c)
    UNION ALL SELECT f.i, 1, 列.o, '.' || 列.c || ': 空の値か文字列でない' FROM 欄 f JOIN 列 ON f.k = 列.c WHERE f.t <> 'text' OR 空か(f.v)
    UNION ALL SELECT i, 2, 欄.rowid, '.' || k || ': 決まった欄の外の欄' FROM 欄 WHERE k NOT IN (SELECT c FROM 列)
    UNION ALL SELECT i, 3, 0, '.ID: 形が TC-<番号> でない: ' || 字 FROM 欄 WHERE k = 'ID' AND t = 'text' AND NOT v REGEXP '^TC-[0-9]+$'
    UNION ALL SELECT i, 4, 0, '.分類: 決まった値(' || (SELECT group_concat(v, '、' ORDER BY o) FROM 種類) || ')の外: ' || 字 FROM 欄 WHERE k = '分類' AND t = 'text' AND v <> '' AND v NOT IN (SELECT v FROM 種類)
    UNION ALL SELECT a.i, 5, 0, '.直したか: 分類が ' || a.v || ' なので「' || CASE WHEN s.直す THEN 'はい' ELSE '不要' END || '」のはずが ' || d.字 FROM 欄 a JOIN 種類 s ON a.v = s.v JOIN 欄 d ON d.i = a.i AND d.k = '直したか' WHERE a.k = '分類' AND a.t = 'text' AND d.t = 'text' AND d.v <> CASE WHEN s.直す THEN 'はい' ELSE '不要' END
    UNION ALL SELECT i, 6, 0, '.4 点の点検: 決まった形の外: ' || 字 FROM 欄 WHERE k = '4 点の点検' AND t = 'text' AND v <> '' AND v <> 'なし' AND NOT v REGEXP '^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$'
    UNION ALL SELECT i, 7, 0, '.判定(はいの数/人数): 「なし」か「<はいの数>/<人数>」の形の外: ' || 字 FROM 欄 WHERE k = '判定(はいの数/人数)' AND t = 'text' AND v <> '' AND v <> 'なし'
      AND NOT (v REGEXP '^[0-9]+/[0-9]+$' AND CAST(substr(v, 1, instr(v, '/') - 1) AS REAL) <= CAST(substr(v, instr(v, '/') + 1) AS REAL))
  );
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '引数', '引数が、元=<仕分け.json のパス> の形でない', '引数をこの形にそろえて、もう一度実行する', 2 FROM (SELECT 1) WHERE EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り') OR NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '元の誤り' UNION ALL SELECT 1 FROM 全)
  UNION ALL SELECT '元', (SELECT 値 FROM 値 WHERE 名前 = '元のパス') || ' を JSON として読めない(' || 値 || ')', 'パスと、JSON の書き方を確かめて、もう一度実行する', 1 FROM 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT '元', '仕分けの形から外れた箇所が ' || count(*) || ' 件ある' || char(10) || group_concat(文, char(10) ORDER BY a, i, b, c), '上の行の箇所を直してから、もう一度実行する', 1 FROM 外れ HAVING count(*) > 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('問題なし: ' || (SELECT 値 FROM 値 WHERE 名前 = '元のパス')) UNION ALL SELECT '行', (SELECT json_group_array(文 ORDER BY a, i, b, c) FROM 外れ);
CREATE TABLE 要る入力(名前 TEXT);
