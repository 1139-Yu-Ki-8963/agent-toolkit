-- 目的: apply-answers の答えの文から、候補の番号ごとの答えか、読めないかを決める(仕様台帳.mjs の readAnswers が使う)
-- 入力: 単位(中身は {単位: [{番号: 文が答える番号の配列, 字: 候補 1 件の答えの文(読めないときは null), 読み: 番号を書いた答えの [[番号, 答え], …](読めないときは null)}, …], 継ぎ: JavaScript の組が初めから持つ欄の名前})。字があるか null の単位は、候補 1 件の答え
-- 出す物: 行([[単位の場所, 番号, 答えか null], …]。単位の順、番号の順)。null は読めない
CREATE TABLE 要る入力 AS SELECT '単位' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 単 AS SELECT u.key AS i, u.value AS v, u.value ->> '$."字"' AS 字 FROM ファイル, json_each(中身, '$."単位"') u WHERE 名前 = '単位';
CREATE TABLE 読み AS SELECT i, p.value ->> '$[0]' AS n, p.value ->> '$[1]' AS 答え FROM 単, json_each(v, '$."読み"') p WHERE json_type(v, '$."読み"') = 'array';
CREATE INDEX 読みの番号 ON 読み(i, n);
CREATE VIEW 出す物(名前, 中身) AS SELECT '行', (SELECT json_group_array(json_array(i, n, 答え) ORDER BY i, k) FROM (SELECT 単.i AS i, b.key AS k, b.value AS n,
    CASE WHEN json_type(v, '$."字"') IS NULL THEN (SELECT 答え FROM 読み r WHERE r.i = 単.i AND r.n = b.value)
      WHEN 字 = '承認する' THEN '承認' WHEN 字 = '却下する' THEN '却下' WHEN 字 = '今は決めない' THEN '今は決めない'
      -- 組が初めから持つ欄の名前(constructor など)の答えは、これまでと同じく、承認でない答え(却下)にする
      WHEN 字 IN (SELECT value FROM ファイル, json_each(中身, '$."継ぎ"') WHERE 名前 = '単位') THEN '却下' END AS 答え
  FROM 単, json_each(v, '$."番号"') b));
