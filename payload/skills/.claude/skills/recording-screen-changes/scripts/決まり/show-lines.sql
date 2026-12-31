-- 一時フォルダの 出力.json の表示の行をそのまま出す。使い方: node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-lines.sql" フォルダ:=<一時フォルダ>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir;
CREATE VIEW 出力 AS SELECT 読み解く(全文(rtrim(dir, '/') || '/出力.json')) AS j FROM v WHERE dir <> '';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の一時フォルダがない', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/show-lines.sql" フォルダ:="<一時フォルダ>" の形で実行する', 2 FROM v WHERE ifnull(dir, '') = ''
  UNION ALL SELECT dir, '出力.json を読めない', 'step 3-1 からやり直す', 5 FROM v WHERE dir <> '' AND NOT EXISTS(SELECT 1 FROM 出力 WHERE json_type(j, '$."表示の行"') = 'array');
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_extract(j, '$."表示の行"') FROM 出力;
