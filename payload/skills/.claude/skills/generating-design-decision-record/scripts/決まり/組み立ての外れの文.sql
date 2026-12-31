-- 目的: compose-rules.mjs の resultProblems が、決まり 決まり/check-extracted-rules.sql が返した問題の一覧から、外れの文を受け取る
-- 入力: 問題(中身は {問題: [{場所, 理由, 直し方}]})
-- 出す物: 行(場所が「結果」の問題は理由だけ、ほかは「<場所>: <理由>。直し方: <直し方>」の配列)。NUL と片方だけのサロゲートを変えないように、JSON の字のままつなぐ
CREATE TABLE 要る入力 AS SELECT '問題' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', '[' || ifnull(group_concat('"' || iif(所 = '"結果"', 理, substr(所, 2, length(所) - 2) || ': ' || 理 || '。直し方: ' || 直) || '"', ',' ORDER BY 順), '') || ']'
  FROM (SELECT e.key AS 順, e.value -> '$.場所' AS 所, substr(e.value -> '$.理由', 2, length(e.value -> '$.理由') - 2) AS 理, substr(e.value -> '$.直し方', 2, length(e.value -> '$.直し方') - 2) AS 直
    FROM ファイル f, json_each(f.中身, '$.問題') e WHERE f.名前 = '問題');
