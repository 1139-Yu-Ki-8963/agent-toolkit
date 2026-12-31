-- 期待結果の項ごとの、形(注記に書いてよい字)と残る値を出す(step 2-10 と 3-14 の材料)
-- 入力: 項の元(中身 = { 項: 行ごとの [{ n, 文, 伏せた文 }], 合言葉: パスワードの配列 })。e2e-facts.mjs の caseFacts が、決まり/行の材料.sql のあとに judgeSync で流す。伏せた文 は、JavaScript がパスワードの字を伏せた文
-- 形 は、文、伏せた文、その 2 つの字の形を伏せた字。残る値 は、文の「」の字のうち、パスワードでなく、字の形を伏せても残る字
-- 終了コード: なし(合否は、読む側の決まりが決める)
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '項の元';
CREATE TABLE 行 AS SELECT x.key AS k, x.value AS 項ら FROM a, json_each(j, '$."項"') x;
CREATE TABLE 項 AS SELECT 行.k, i.key AS i, i.value ->> '$.n' AS n, i.value ->> '$."文"' AS 文, i.value ->> '$."伏せた文"' AS 伏 FROM 行, json_each(行.項ら) i;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT NULL, NULL, NULL, NULL WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '項', (SELECT json_group_array(json((SELECT json_group_array(json_object(
      '形', json((SELECT json_group_array('// 期待結果 ' || n || '. ' || v ORDER BY o) FROM (SELECT v, min(o) AS o FROM (SELECT 0 AS o, 項.文 AS v UNION ALL SELECT 1, 項.伏 UNION ALL SELECT 2, 伏せる(項.文) UNION ALL SELECT 3, 伏せる(項.伏)) GROUP BY v))),
      '残る値', json((SELECT json_group_array(q.value ORDER BY q.key) FROM json_each(全部の語('「([^「」]+)」', 文)) q
        WHERE q.value NOT IN (SELECT value FROM a, json_each(j, '$."合言葉"')) AND q.value IN (SELECT value FROM json_each(全部の語('「([^「」]+)」', 伏せる(文))))))) ORDER BY i)
    FROM 項 WHERE 項.k = 行.k)) ORDER BY 行.k) FROM 行);
