-- 解析のフォルダのファイルを、拡張子で、解析するか、読めなかった資料に数えるか、読み飛ばすかを決める。台帳の部品.mjs の parseSources が、ファイル「材料」に { 文書: 設計の文書のフォルダか, 拡張子, 読める: 読める拡張子の一覧, 別: 読めない言語のソースの拡張子の一覧 } を渡す。出す物の 扱い は、{ 解析: 真偽, 理由: 読めなかった理由か null }
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE VIEW 元(文書, e, 読める, 別) AS SELECT 中身 ->> '$."文書"', 中身 ->> '$."拡張子"', 中身 -> '$."読める"', 中身 -> '$."別"' FROM ファイル WHERE 名前 = '材料';
CREATE VIEW 出す物(名前, 中身) AS SELECT '扱い', json_object(
  '解析', json(CASE WHEN e IN (SELECT value FROM json_each(読める)) THEN 'true' ELSE 'false' END),
  '理由', CASE WHEN e IN (SELECT value FROM json_each(読める)) THEN NULL
    WHEN 文書 THEN CASE e WHEN '' THEN '拡張子がない' ELSE e END || ' は読めない'
    WHEN e IN (SELECT value FROM json_each(別)) THEN e || ' は読めない' END) FROM 元;
