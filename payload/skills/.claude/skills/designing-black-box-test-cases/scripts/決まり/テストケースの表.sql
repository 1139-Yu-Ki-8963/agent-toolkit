-- 委任先に渡すテストケースの表を、途中の結果の JSON(step 5-2 か 5-5 の結果)から書く(step 5-3)。テストケースが 0 件なら「なし」の 1 行
-- 欄の値がオブジェクトのとき(前提条件など)は、直す前の表と同じく [object Object] になる
-- 入力は 元=<途中の結果の JSON のパス> 表:=<表を書くパス>。終了は 0、1(読めない、欄がない、書けない)、2(引数)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '元のパス') AS src, (SELECT 値 FROM 値 WHERE 名前 = '表' AND 値 <> '') AS out;
CREATE VIEW 結果 AS SELECT CASE WHEN ifnull(json_type(中身, '$."決まりと突き合わせたテストケース"'), 'null') <> 'null' THEN '$."決まりと突き合わせたテストケース"' ELSE '$."期待結果の漏れを見たテストケース"' END AS 道, 中身 AS j FROM ファイル WHERE 名前 = '元';
CREATE VIEW ケース AS SELECT e.key AS i, e.value AS c FROM 結果, json_each(結果.j, 結果.道) e WHERE json_type(結果.j, 結果.道) = 'array';
CREATE VIEW 段(i, k, 文) AS SELECT ケース.i, f.column1, group_concat((s.key + 1) || '. ' || (s.value ->> ('$."' || f.column1 || '"')), ' ' ORDER BY s.key)
  FROM ケース, (VALUES ('手順'), ('期待結果')) f, json_each(CASE WHEN json_type(ケース.c, '$."手順"') = 'array' THEN ケース.c -> '$."手順"' ELSE '[]' END) s
  WHERE s.type = 'object' AND ifnull(s.value ->> ('$."' || f.column1 || '"'), '') NOT IN ('', 0) GROUP BY ケース.i, f.column1;
CREATE VIEW 欄(i, k, v) AS
  SELECT ケース.i, f.column1, (CASE json_type((ケース.c -> ('$."' || f.column2 || '"'))) WHEN 'object' THEN '[object Object]' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'array' THEN (SELECT ifnull(group_concat(CASE a.type WHEN 'object' THEN '[object Object]' WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE ifnull(a.value, '') END, ','), '') FROM json_each((ケース.c -> ('$."' || f.column2 || '"'))) a) ELSE (ケース.c -> ('$."' || f.column2 || '"')) ->> '$' END) FROM ケース, (VALUES (1, 'ID'), (2, '対象'), (3, 'テスト観点'), (4, '確かめること'), (5, '前提条件'), (6, '準備')) f
  UNION ALL SELECT ケース.i, f.column1, (SELECT 文 FROM 段 WHERE 段.i = ケース.i AND 段.k = f.column2) FROM ケース, (VALUES (7, '手順'), (8, '期待結果')) f;
CREATE VIEW 行(i, s) AS SELECT i, '| ' || group_concat(replace(replace(replace(ifnull(v, ''), char(13) || char(10), ' '), char(10), ' '), '|', '\|'), ' | ' ORDER BY k) || ' |' FROM 欄 GROUP BY i;
CREATE VIEW 文 AS SELECT CASE WHEN EXISTS (SELECT 1 FROM 行) THEN '| ID | 対象 | テスト観点 | 確かめること | 前提条件 | 準備 | 手順 | 期待結果 |' || char(10) || '|---|---|---|---|---|---|---|---|' || char(10) || (SELECT group_concat(s, char(10) ORDER BY i) FROM 行) ELSE 'なし' END || char(10) AS s;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 場所, 理由, 直し方, 終了 FROM (
  SELECT 1 AS 順, '引数' AS 場所, '引数が、元=<途中の結果の JSON のパス> 表:=<表を書くパス> の形でない' AS 理由, '引数をこの形にそろえて、もう一度実行する' AS 直し方, 2 AS 終了 FROM v
    WHERE src IS NULL OR out IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, src, src || ' を JSON として読めない(' || CASE WHEN 値 GLOB 'E[A-Z]*:*' THEN substr(値, 1, instr(値, ':') - 1) ELSE 値 END || ')', '途中の結果の JSON のパスを確かめてから、もう一度実行する', 1 FROM v, 値 WHERE 名前 = '元の誤り'
  UNION ALL SELECT 3, src, src || ' に、テストケースの欄がない(step 5-2 か 5-5 の結果でない)', '途中の結果の JSON のパスを確かめてから、もう一度実行する', 1 FROM v, 結果 WHERE ifnull(json_type(結果.j, 結果.道), '') <> 'array') ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', json_array(json_object('先', out, '中身', (SELECT s FROM 文))) FROM v
  UNION ALL SELECT '書けない', json_object('理由', '{先} に書けない', '次', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する', '終了', 1)
  UNION ALL SELECT '表示', json_array('書いた: ' || out || '(テストケース ' || (SELECT count(*) FROM ケース) || ' 件)') FROM v;
