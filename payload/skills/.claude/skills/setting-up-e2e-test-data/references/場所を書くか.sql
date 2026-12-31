-- place が、今の場所の JSON と比べるかと、書くかを決める。test-data.mjs の place が judgeSync で読む
-- 入力: 事実 = {外れ: 元の JSON の外れの数, 比べるだけ: --compare か, 聞く: --ask か, 比べた結果: 「ない」「同じ」「違う」(比べる前と比べないときは null)}
-- 出す物「結果」: {比べる, 上書きを聞く, 書く}。外れがあるときは、比べも書きもしない。--ask は、ファイルがないときだけ書き、違うときは上書きするファイルを出す
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('事実');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE v AS SELECT 中身 ->> '$."外れ"' = 0 AS 無, 中身 ->> '$."比べるだけ"' AS 比べ, 中身 ->> '$."聞く"' AS 聞, 中身 ->> '$."比べた結果"' AS 結果 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 出す物(名前, 中身) AS SELECT '結果', (SELECT json_object(
    '比べる', json(iif(無 AND (比べ OR 聞), 'true', 'false')),
    '上書きを聞く', json(iif(聞 AND 結果 IS '違う', 'true', 'false')),
    '書く', json(iif(無 AND NOT 比べ AND NOT (聞 AND 結果 IS NOT 'ない'), 'true', 'false'))) FROM v);
