-- 決まり/write-record.sql が shared/記録.sql を流す前に、確かめる値(今の記録の節に、足す節を続けた記録)と単位を、記録.sql の入力の名前で置く
INSERT INTO ファイル
WITH 値行 AS (SELECT
  (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir,
  (SELECT 値 FROM 値 WHERE 名前 = '工程') AS stage,
  ifnull((SELECT json_extract(読み解く(全文(s.値 || '/assets/共通のスクリプトの値.json')), '$."工程と元のJSONを受け取る"') FROM 値 s WHERE s.名前 = 'スキルのフォルダ'), 0) AS 工程あり),
今 AS (SELECT *, rtrim(dir, '/') || CASE WHEN 工程あり THEN '/cases/' || stage || '/記録.json' ELSE '/info/記録.json' END AS 先 FROM 値行),
前 AS (SELECT CASE WHEN 工程あり AND json_valid(全文(先)) THEN 全文(先) END AS t FROM 今)
SELECT '元', '', json(CASE
  WHEN t IS NOT NULL AND (json_type(t) IS NOT 'object' OR json_type(t, '$."節"') IS NOT 'array') THEN t
  ELSE json_object('工程', CASE WHEN 工程あり THEN ifnull(json_extract(t, '$."工程"'), stage) ELSE 'なし' END, '節', json((SELECT json_group_array(json(v)) FROM (
    SELECT 0 AS o, j.key AS i, CASE WHEN j.type IN ('object', 'array') THEN j.value ELSE json_quote(j.value) END AS v FROM json_each(ifnull(json_extract(t, '$."節"'), '[]')) j
    UNION ALL SELECT 1, 0, 中身 FROM ファイル WHERE 名前 = '節' ORDER BY o, i)))) END) FROM 今, 前;
INSERT INTO 値 VALUES ('単位', '全体');
