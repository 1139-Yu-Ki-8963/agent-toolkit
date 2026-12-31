-- ファイルの行の数を出す(step 2-3)。入力は ファイル:=<ファイルのパス>。最後の改行は行に数えず、空のファイルは 0
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW v AS SELECT (SELECT 値 FROM 値 WHERE 名前 = 'ファイル') AS p;
CREATE VIEW t AS SELECT p, 全文(p) AS s FROM v;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '引数', '引数の数が違う。', 'node ../共通/scripts/shared/書き出す.mjs 決まり/行の数.sql ファイル:="<ファイルのパス>" の形で、ファイルのパスを 1 つ渡して実行する。', 2 FROM v WHERE p IS NULL OR EXISTS (SELECT 1 FROM 値 WHERE 名前 NOT IN ('ファイル', 'スキルのフォルダ'))
  UNION ALL SELECT p, p || ' を読めない(' || CASE WHEN NOT 在るか(p) THEN 'ENOENT' WHEN フォルダか(p) THEN 'EISDIR' ELSE 'EACCES' END || ').', 'ファイルのパスと権限を確かめてから、もう一度頼む。', 1 FROM t WHERE p IS NOT NULL AND s IS NULL;
CREATE VIEW 出す物(名前, 中身) AS SELECT '表示', json_array(CASE WHEN s = '' THEN 0 ELSE length(s) - length(replace(s, char(10), '')) + (substr(s, -1) <> char(10)) END) FROM t;
