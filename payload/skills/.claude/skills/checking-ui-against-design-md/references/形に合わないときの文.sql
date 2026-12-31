-- 直さないと決めた箇所の一覧.json と 直す指摘の選択.json を、読む前と書いたあとに断るかと、その文を決める。入力「物」は {種, 道, 本, 空を許す, 結果, 行}(種は文に出す名前、本はファイルの全文でないときは null、結果と行は 確かめる.mjs の形の確かめの終了コードと外れの行)。空を許す が真のときは、ファイルがないか空なら断らず、出す物「空」を真にする。list-sarif.mjs が渡して流す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('物');
CREATE VIEW 物 AS SELECT 中身 ->> '$.種' AS 種, 中身 ->> '$.道' AS 道, 中身 ->> '$.結果' AS 結果, 中身 -> '$.行' AS 行,
  中身 ->> '$.空を許す' AND (中身 ->> '$.本' IS NULL OR 空か(中身 ->> '$.本')) AS 空 FROM ファイル WHERE 名前 = '物';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT 道, 道 || ' が' || 種 || 'の形に合わない(' || ifnull((SELECT group_concat(value, ' / ' ORDER BY key) FROM json_each(物.行)), '') || ')', '', 1 FROM 物 WHERE NOT 空 AND 結果 <> 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '空', iif(空, 'true', 'false') FROM 物;
