-- 調べる候補の番号の一覧と選び方を、依頼の指定、前の回の引き継ぎ、決まりを持つ候補、すべての候補の順で決める(step 3-3)。
-- 入力は 引数:=''<JSON>'' か ファイル=<JSON のファイルのパス>。JSON の欄は 候補の目録、候補の指定、候補の選び直し、前の回の候補
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW j AS SELECT CASE WHEN json_valid(s) THEN s END AS o, s FROM (
  SELECT 中身 AS s FROM ファイル WHERE 名前 = 'ファイル' UNION ALL SELECT 値 FROM 値 WHERE 名前 = '引数');
CREATE VIEW 目録 AS SELECT c.key AS 順, c.value ->> '番号' AS 番号, c.value ->> '名前' AS 名前, c.value ->> '出典' AS 出典, c.value ->> '中身の濃さ' AS 濃さ,
  c.type = 'object' AND json_type(c.value, '$."番号"') IS 'text' AND json_type(c.value, '$."名前"') IS 'text' AND json_type(c.value, '$."出典"') IS 'text' AND (c.value ->> '中身の濃さ') IN ('決まりまで書かれている', '一部だけ', '名前だけ') AS 良い
  FROM j, json_each(CASE WHEN json_type(j.o, '$."候補の目録"') = 'array' THEN j.o -> '$."候補の目録"' ELSE '[]' END) c;
CREATE VIEW 語 AS SELECT w.key AS 順, w.value AS 語 FROM j, json_each(j.o, '$."候補の指定"') w WHERE json_type(j.o, '$."候補の指定"') = 'array';
CREATE VIEW 問題(場所, 理由, 直し方, 終了)
AS WITH p(順, 理由) AS (
  SELECT 1, '引数が、引数:=''<JSON>'' か ファイル="<JSON のファイルのパス>" の形でない' WHERE NOT EXISTS (SELECT 1 FROM j) AND NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = 'ファイルの誤り') OR (SELECT count(*) FROM j) > 1 OR EXISTS (SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT 2, '入力のファイル ' || (SELECT 値 FROM 値 WHERE 名前 = 'ファイルのパス') || ' を読めない' FROM 値 WHERE 名前 = 'ファイルの誤り' AND 全文((SELECT 値 FROM 値 WHERE 名前 = 'ファイルのパス')) IS NULL
  UNION ALL SELECT 3, '入力が JSON として読めない' FROM j WHERE o IS NULL UNION ALL SELECT 3, '入力が JSON として読めない' FROM 値 WHERE 名前 = 'ファイルの誤り' AND 全文((SELECT 値 FROM 値 WHERE 名前 = 'ファイルのパス')) IS NOT NULL
  UNION ALL SELECT 4, '入力の欄(候補の目録、候補の指定、候補の選び直し、前の回の候補)の形が違う' FROM j WHERE o IS NOT NULL AND (
    json_type(o, '$."候補の目録"') IS NOT 'array' OR json_type(o, '$."候補の指定"') IS NOT 'array' OR ifnull(o ->> '$."候補の選び直し"', '') NOT IN ('選び直す', '選び直さない') OR ifnull(json_type(o, '$."前の回の候補"'), '') NOT IN ('null', 'array') OR EXISTS (SELECT 1 FROM 目録 WHERE 良い IS NOT 1)))
SELECT '入力', 理由, 'スキルの手順の誤りとして、チャットで AI に伝える', 2 FROM p ORDER BY 順;
CREATE VIEW 指定 AS SELECT c.順, c.番号 FROM 目録 c WHERE EXISTS (SELECT 1 FROM 語 w WHERE CASE WHEN w.語 REGEXP '^(?:候補|[A-Za-z]+)-\d+$'
  THEN c.番号 REGEXP '\d+$' AND CAST(substr(c.番号, length(rtrim(c.番号, '0123456789')) + 1) AS INTEGER) = CAST(substr(w.語, instr(w.語, '-') + 1) AS INTEGER)
  ELSE instr(c.番号 || ' ' || c.名前, w.語) > 0 END);
CREATE VIEW 前 AS SELECT p.key AS 順, ifnull(
    (SELECT c.順 FROM 目録 c WHERE c.名前 = p.value ->> '名前' ORDER BY c.順 LIMIT 1),
    (SELECT c.順 FROM 目録 c WHERE 刈る(c.出典) = 刈る(ifnull(p.value ->> '出典', 'undefined')) ORDER BY c.順 LIMIT 1)) AS 当
  FROM j, json_each(j.o, '$."前の回の候補"') p WHERE json_type(j.o, '$."前の回の候補"') = 'array';
CREATE VIEW 決め AS SELECT
  CASE WHEN NOT EXISTS (SELECT 1 FROM 目録) THEN 1 WHEN EXISTS (SELECT 1 FROM 指定) THEN 2
    WHEN json_type(o, '$."前の回の候補"') = 'array' AND o ->> '$."候補の選び直し"' = '選び直さない' AND NOT EXISTS (SELECT 1 FROM 前 WHERE 当 IS NULL) THEN 3
    WHEN EXISTS (SELECT 1 FROM 目録 WHERE 濃さ <> '名前だけ') THEN 4 ELSE 5 END AS 道,
  CASE WHEN EXISTS (SELECT 1 FROM 語) THEN '(候補の指定「' || (SELECT group_concat(語, '」「' ORDER BY 順) FROM 語) || '」に当たる候補がない)' END AS 補足 FROM j;
CREATE VIEW 選ぶ(順, 番号) AS SELECT c.順, c.番号 FROM 目録 c, 決め d WHERE
  CASE d.道 WHEN 2 THEN c.順 IN (SELECT 順 FROM 指定) WHEN 3 THEN c.番号 IN (SELECT x.番号 FROM 目録 x WHERE x.順 IN (SELECT 当 FROM 前)) WHEN 4 THEN c.濃さ <> '名前だけ' WHEN 5 THEN 1 ELSE 0 END;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array('' || json_patch(json_object('選んだ候補', json((SELECT json_group_array(番号 ORDER BY 順) FROM 選ぶ)),
  '選び方', CASE 道 WHEN 1 THEN '候補がない' WHEN 2 THEN '依頼の文面で指定した' WHEN 3 THEN '前の回の選択を引き継いだ' WHEN 4 THEN '決まりを持つ候補のすべて' ELSE 'すべての候補' END),
  CASE WHEN 道 > 2 AND 補足 IS NOT NULL THEN json_object('補足', 補足) ELSE '{}' END)) FROM 決め;
