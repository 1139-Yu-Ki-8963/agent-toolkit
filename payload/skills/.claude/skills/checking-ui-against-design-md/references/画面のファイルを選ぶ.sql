-- 目的: list-ui-files.js が流す決まり。読んだファイルの名前の配列から、画面のファイルの番号と秘密の情報のファイルの番号を返し、列挙で飛ばすフォルダの名前の一覧を返す(選び方、秘密の名前の形、飛ばすフォルダは 画面のファイルを探す.sql に持つ)
-- 引数: スキルのフォルダ:=<このスキルのフォルダの道> と、入力「名」(ファイルの名前の配列)
-- 先に: 画面のファイルを探す.sql
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('スキルのフォルダ'), ('名');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '番', (SELECT json_group_array(番) FROM 選んだ)
  UNION ALL SELECT '秘密', (SELECT json_group_array(番) FROM 名の行 WHERE 秘密)
  UNION ALL SELECT '飛ばす', (SELECT json_group_array(名) FROM 作った物);
