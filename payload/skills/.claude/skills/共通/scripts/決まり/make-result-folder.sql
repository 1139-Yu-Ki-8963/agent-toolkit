-- 結果のフォルダと、直下の .gitignore(中身は * の 1 行)を作る。中身が同じなら書き直さない。
-- 使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/make-result-folder.sql フォルダ:=<結果のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT ifnull((SELECT 値 FROM 値 WHERE 名前 = 'フォルダ'), '') AS dir;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '結果のフォルダが渡されていない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-result-folder.sql" フォルダ:="<結果のフォルダ>" の形で、もう一度実行する。', 2 FROM v
  WHERE dir = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 NOT IN ('フォルダ', 'スキルのフォルダ'));
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN 全文(dir || '/.gitignore') IS '*' || char(10) THEN '[]' ELSE json_array(json_object('先', dir || '/.gitignore', '中身', '*' || char(10))) END FROM v
  UNION ALL SELECT '書けない', json_object('理由', '結果のフォルダ ' || dir || ' を作れない({先})。', '次', 'フォルダの権限を確かめてから、もう一度依頼する。') FROM v
  UNION ALL SELECT '表示', json_array(json_object('結果のフォルダ', dir) || '') FROM v;
