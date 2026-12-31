-- 結果のフォルダと、その .gitignore を作る。使い方: node ../共通/scripts/shared/書き出す.mjs 決まり/make-inventory-result-folder.sql フォルダ:=<結果のフォルダ>
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'フォルダ') AS dir;
CREATE VIEW 前の結果 AS SELECT group_concat(value, '、') AS s FROM v, json_each('["画面の見た目の現状調査結果.json","画面の見た目の現状調査結果.html","部品の候補の選択.json","部品の候補の選択.html"]') WHERE 在るか(rtrim(dir, '/') || '/' || value);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '結果のフォルダを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/make-inventory-result-folder.sql" フォルダ:="<結果のフォルダ>" の形で、もう一度実行する。', 2 FROM v WHERE ifnull(dir, '') = '' OR EXISTS(SELECT 1 FROM 値 WHERE 名前 = '余り')
  UNION ALL SELECT dir, '結果のフォルダ ' || dir || ' に、前の実行の結果(' || s || ')がある。', '結果のフォルダの名前は開始した分で決まるので、1 分以上待ってから、もう一度依頼する。', 1 FROM v, 前の結果 WHERE s IS NOT NULL;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '書く', CASE WHEN 在るか(rtrim(dir, '/') || '/.gitignore') THEN '[]' ELSE json_array(json_object('先', rtrim(dir, '/') || '/.gitignore', '中身', '*' || char(10))) END FROM v
  UNION ALL SELECT '書けない', json_object('理由', '結果のフォルダ ' || dir || ' か、.gitignore を作れない({先})。', '次', 'フォルダの権限を確かめてから、もう一度依頼する。') FROM v
  UNION ALL SELECT '表示', json_array('作った: ' || dir) FROM v;
