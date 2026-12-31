-- DESIGN.md の front matter が読めない理由を決める。build-html.mjs の readDesign が、読み取る前は「ある」、読み取ったあとは「型」(読んだ値の型の名前)を渡す。出す物「読めない」は、理由の文か null。中止の文は、共通の 決まり/DESIGN.mdの形の確かめ.sql が組む
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
SELECT '読めない', json_quote(CASE
  WHEN NOT 中身 ->> '$."ある"' THEN 'DESIGN.md が front matter を持たない'
  WHEN 中身 ->> '$."型"' <> 'object' THEN 'front matter がキーと値の対応でない' END)
FROM ファイル WHERE 名前 = '事実';
