-- tryfiles [<工程>]: cases/<工程>/ に、名前が「試し-」で始まるファイルがない。<工程> を渡すと、ほかの工程の残りにそう書く
-- 先に: 前.sql
-- 後に: 後.sql
CREATE VIEW 確かめ AS SELECT 'tryfiles' AS 名, 'cases/<工程>/ の「試し-」で始まるファイルを work/.e2e/try-files/ に 試し-<工程>-<ID>.e2e.ts の名前で移し、import のパスの頭を ../../../lib/ にする' AS 直し方;
INSERT INTO 外れ SELECT 'cases/' || d.value || '/' || f.value || ': 試しのファイルが残っている' || CASE WHEN ifnull((SELECT v FROM 引数 WHERE i = 0), '') <> '' AND d.value <> (SELECT v FROM 引数 WHERE i = 0) THEN '(ほかの工程の残り。その工程の準備で移すか、e2e のフォルダの外に移す)' ELSE '' END
  FROM json_each(一覧('cases', 0)) d, json_each(CASE WHEN フォルダか('cases/' || d.value) THEN 一覧('cases/' || d.value, 0) ELSE '[]' END) f
  WHERE substr(f.value, 1, 3) = '試し-' ORDER BY d.value, f.value;
