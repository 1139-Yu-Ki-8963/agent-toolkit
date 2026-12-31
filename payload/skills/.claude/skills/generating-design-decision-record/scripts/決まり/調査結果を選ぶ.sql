-- 目的: プロジェクトのフォルダの design-inventory-results/ の、名前が最も新しいフォルダの 画面の見た目の現状調査結果.json の道を、値 調査結果 に入れる。決まり/find-inventory.sql が、共通の 決まり/調査結果を読む.sql の前に流す
UPDATE 値 SET 値 = 解く(値) WHERE 名前 = 'プロジェクト' AND 値 <> '';
CREATE TABLE 選んだ所 AS SELECT project, 置き場, 置き場 || '/' || (SELECT max(value) FROM json_each(一覧(置き場, 0)) WHERE フォルダか(置き場 || '/' || value) AND NOT リンクか(置き場 || '/' || value)) AS フォルダ
  FROM (SELECT 値 AS project, rtrim(値, '/') || '/design-inventory-results' AS 置き場 FROM 値 WHERE 名前 = 'プロジェクト' AND 値 <> '');
INSERT INTO 値 SELECT '調査結果', フォルダ || '/画面の見た目の現状調査結果.json' FROM 選んだ所 WHERE フォルダ IS NOT NULL;
