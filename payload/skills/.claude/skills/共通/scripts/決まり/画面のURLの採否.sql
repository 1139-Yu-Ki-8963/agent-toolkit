-- 準備情報の画面の一覧の行のうち、画面の一覧に入れる行の番号を決める(test-cases.mjs の screenUrlMap)。入れるのは、名前が空でなく、URL が http(s) か / で始まる行で、同じ名前は先の行だけ
-- 入力: 行 の欄「行」は [{名, 頭}] の配列。名 は刈った画面の名前の hex、頭 は刈った URL の頭(NUL と片方だけのサロゲートは x)
-- 出す物: 行(入れる行の番号の配列)
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 事 AS SELECT CAST(e.key AS INTEGER) AS i, e.value ->> '$."名"' AS 名, e.value ->> '$."頭"' AS 頭 FROM ファイル f, json_each(f.中身, '$."行"') e WHERE f.名前 = '行';
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', json_group_array(i ORDER BY i) FROM (SELECT min(i) AS i FROM 事 WHERE 名 <> '' AND regexp('^(https?://|/)', 頭) GROUP BY 名);
