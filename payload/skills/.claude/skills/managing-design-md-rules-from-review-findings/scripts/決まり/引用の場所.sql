-- 指摘の引用が、今のファイルの行にあるかを確かめる。入力「引用」は指摘の全件の [{番, file, 始, 終, quote, 頭, kind}](番は指摘の並びの番号、頭は理由に出す引用の先頭)。確かめるのは、ファイルと行と引用がそろい、kind が insert でない指摘だけ。基準のフォルダは、プロジェクトのフォルダ。common.mjs の quoteProblems が渡して流す。場所は番、理由は、ファイルと行を持つ 1 行
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES('引用');
-- 欠けの判定は JSON の字で行う(NUL で始まる字を、空の字と取り違えないため)。行の範囲 が欠けた file で呼ばれないように、先に表にする
CREATE TABLE 引用 AS SELECT e.key AS 順, e.value ->> '$.番' AS 番, e.value ->> '$.file' AS file, e.value ->> '$.始' AS 始, e.value ->> '$.終' AS 終, e.value ->> '$.quote' AS quote, e.value ->> '$.頭' AS 頭 FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '引用'
  AND coalesce(e.value -> '$.file', 'null') NOT IN ('null', 'false', '0', '""') AND coalesce(e.value -> '$.始', 'null') NOT IN ('null', 'false', '0', '""')
  AND coalesce(e.value -> '$.quote', 'null') NOT IN ('null', 'false', '0', '""') AND e.value -> '$.kind' IS NOT '"insert"';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 番, iif(文 IS NULL, file || ' を読めない', file || ':' || 始 || ' に引用「' || 頭 || '」がない'), NULL, 1
  FROM (SELECT *, 行の範囲(file, 始, 終) AS 文 FROM 引用) WHERE 文 IS NULL OR instr(そろえ(文), そろえ(quote)) = 0 ORDER BY 順;
