-- 総合の手順の途中で開いてよい URL の行を決める(test-cases.mjs の middleUrlsOf)。工程が総合で、手順の「」の字が画面の一覧の名前と同じときだけ出し、1 つの手順の同じ名前は 1 回にする
-- 入力: 手順 の欄「工程」は工程の字(字でなければ空)、「画面」は画面の一覧の名前の hex の配列、「名」は [{手順, 名}] の配列(手順は 0 からの番号、名は「」の中の刈った字の hex。出た順)
-- 出す物: 対象(工程が総合か)、行(開いてよい名の、配列の中の番号)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 元 AS SELECT 中身 AS j, 中身 ->> '$."工程"' = '総合' AS 対象 FROM ファイル WHERE 名前 = '手順';
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."手順"' AS t, e.value ->> '$."名"' AS 名 FROM 元, json_each(元.j, '$."名"') e;
CREATE TABLE 画面 AS SELECT e.value AS 名 FROM 元, json_each(元.j, '$."画面"') e;
CREATE VIEW 出す物(名前, 中身) AS SELECT '対象', iif((SELECT 対象 FROM 元), 'true', 'false')
  UNION ALL SELECT '行', (SELECT json_group_array(i ORDER BY i) FROM (SELECT min(i) AS i FROM 事, 元 WHERE 元.対象 AND 名 IN (SELECT 名 FROM 画面) GROUP BY t, 名));
