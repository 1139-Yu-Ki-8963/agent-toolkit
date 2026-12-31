-- 目的: common.mjs の書き戻しが流す決まり。案ごとに、同じ案の識別の承認のうち内容のハッシュが合う最後の 1 件の答えを見て、書く、聞き直す、未回答、却下に分ける
-- 引数: 案(書き戻しの案の配列)、承認(承認の記録の配列)
-- 出す物: 書く、聞き直す、未回答、却下。どれも、案の配列の 0 始まりの番号を、案の順に並べた配列
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('案'), ('承認');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 値は JSON の字のまま(->)比べて、数と字を分ける
CREATE TABLE 件 AS SELECT p.key AS i, p.value -> '$."識別"' AS 識別, p.value -> '$."内容のハッシュ"' AS 版 FROM ファイル f, json_each(f.中身) p WHERE f.名前 = '案';
CREATE TABLE 承 AS SELECT a.key AS n, a.value -> '$."案の識別"' AS 識別, a.value -> '$."内容のハッシュ"' AS 版, a.value -> '$."答え"' AS 答え FROM ファイル f, json_each(f.中身) a WHERE f.名前 = '承認';
CREATE TABLE 仕 AS SELECT i, CASE
    WHEN EXISTS (SELECT 1 FROM 承 WHERE 承.識別 IS 件.識別 AND 承.版 IS 件.版) THEN iif((SELECT 答え FROM 承 WHERE 承.識別 IS 件.識別 AND 承.版 IS 件.版 ORDER BY n DESC LIMIT 1) IS '"承認"', '書く', '却下')
    WHEN EXISTS (SELECT 1 FROM 承 WHERE 承.識別 IS 件.識別) THEN '聞き直す'
    ELSE '未回答' END AS 欄 FROM 件;
CREATE VIEW 出す物(名前, 中身) AS SELECT n.column1, (SELECT json_group_array(i ORDER BY i) FROM 仕 WHERE 欄 = n.column1) FROM (VALUES ('書く'), ('聞き直す'), ('未回答'), ('却下')) n;
