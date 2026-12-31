-- node の版が、engines の範囲に合うかを決める。test-env.mjs の satisfies が judgeSync で読む
-- 入力: 版 = {版: [版の 3 つの数], 範囲: [「||」で区切った範囲の 1 つずつ。JSON の字]}
-- 範囲は「^<版>」と「>=<版>」だけを受ける。前から順に見て、形が違うものか、合うものが先に来たほうで決まる
-- 出す物「結果」: {番: 決めた範囲の番号(0 始まり), 形: その範囲の形が合うか}。どれにも合わないときは null
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('版');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 範 AS SELECT c.key AS i, regexp('^"(\^|>=)\d+\.\d+\.\d+"$', c.value) AS 形, iif(substr(c.value, 2, 1) = '^', '^', '>=') AS 記号,
    分ける(substr(c.value, iif(substr(c.value, 2, 1) = '^', 3, 4), length(c.value) - iif(substr(c.value, 2, 1) = '^', 3, 4)), '\.') AS 元
  FROM ファイル f, json_each(f.中身, '$."範囲"') c WHERE f.名前 = '版';
CREATE TABLE 数 AS SELECT v.key AS k, v.value AS n FROM ファイル f, json_each(f.中身, '$."版"') v WHERE f.名前 = '版';
-- 版は、前の桁から比べて、最初に差のある桁で大小が決まる。「^」は、先頭の数が同じ版だけに合う
CREATE VIEW 合う AS SELECT i FROM 範 r WHERE 形
  AND coalesce((SELECT coalesce(d >= 0, 0) FROM (SELECT k, n - CAST(json_extract(r.元, '$[' || k || ']') AS REAL) AS d FROM 数) WHERE d IS NOT 0 ORDER BY k LIMIT 1), 1)
  AND (記号 = '>=' OR coalesce((SELECT n FROM 数 WHERE k = 0) = CAST(json_extract(r.元, '$[0]') AS REAL), 0));
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_object('番', i, '形', 形) FROM 範 WHERE NOT 形 OR i IN (SELECT i FROM 合う) ORDER BY i LIMIT 1);
