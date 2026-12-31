-- 目的: apply-answers の答えの文が読めるかと、番号ごとの答えを決める(仕様台帳.mjs の parseAnswerText が使う)
-- 入力: 答え(中身は {字: 答えの文, 番号: 答えてよい番号の配列})。字の NUL と片方だけのサロゲートは、呼ぶ側が U+FFFD にして渡す(どちらも答えの文に使える字ではない)
-- 出す物: 答え。読めないとき(文の頭が答えの語でない、「承認」か「却下」に番号がない、番号に使えない字がある、番号か範囲の形でない、範囲が逆か 1000 を超えて広い、番号が候補にない)は null。読めるときは [[番号, 答え], …](書いた順。同じ番号は後の答え。書かなかった番号は、そのあとに「今は決めない」)
CREATE TABLE 要る入力 AS SELECT '答え' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
-- 全角の数字、読点、ハイフンの類を、半角にそろえる
CREATE TABLE 文 AS WITH RECURSIVE 替(i, t) AS (
  SELECT 0, 中身 ->> '$."字"' FROM ファイル WHERE 名前 = '答え'
  UNION ALL SELECT i + 1, replace(t, substr('０１２３４５６７８９、，〜~－ー–—', i + 1, 1), substr('0123456789,,------', i + 1, 1)) FROM 替 WHERE i < 18)
  SELECT t FROM 替 WHERE i = 18;
CREATE TABLE 候補 AS SELECT e.key AS i, e.value AS n FROM ファイル, json_each(中身, '$."番号"') e WHERE 名前 = '答え' AND e.type IN ('integer', 'real');
-- 答えの語と、次の答えの語の頭(承、却、今)までの字の組
CREATE TABLE 組 AS SELECT s.key AS si, CASE substr(s.value, 1, 1) WHEN '今' THEN '今は決めない' ELSE substr(s.value, 1, 2) END AS 語,
    substr(s.value, CASE substr(s.value, 1, 1) WHEN '今' THEN 7 ELSE 3 END) AS 体
  FROM 文, json_each(全部の語('((?:承認|却下|今は決めない)[^承却今]*)', t)) s;
CREATE TABLE 片 AS SELECT si, p.key AS pi, 語, p.value AS 字 FROM 組, json_each(分ける(replace(体, 'から', '-'), '[,\s]+')) p WHERE p.value <> '';
CREATE TABLE 範囲 AS SELECT si, pi, 語, regexp('^[0-9]+(?:-[0-9]+)?$', 字) AS 形, CAST(分ける(字, '-') ->> 0 AS REAL) AS a, CAST(coalesce(分ける(字, '-') ->> 1, 分ける(字, '-') ->> 0) AS REAL) AS b FROM 片;
CREATE TABLE 外れ AS SELECT 1 AS x FROM 文 WHERE NOT regexp('^\s*(承認|却下|今は決めない)', t)
  UNION ALL SELECT 1 FROM 組 WHERE (語 <> '今は決めない' AND regexp('^\s*$', 体)) OR NOT regexp('^[0-9,\s\-から]*$', 体)
  UNION ALL SELECT 1 FROM 範囲 r WHERE NOT 形 OR b < a OR b - a > 1000 OR (SELECT count(DISTINCT n) FROM 候補 WHERE n BETWEEN r.a AND r.b AND n = CAST(n AS INTEGER) AND (n - r.a) = CAST(n - r.a AS INTEGER)) < b - a + 1
  UNION ALL SELECT 1 FROM 文 WHERE NOT EXISTS (SELECT 1 FROM 組);
-- 番号ごとの、書いた順の最初の場所と、後の答え
CREATE TABLE 当たり AS SELECT c.n, r.si, r.pi, r.語 FROM 範囲 r JOIN 候補 c ON c.n BETWEEN r.a AND r.b AND c.n = CAST(c.n AS INTEGER);
CREATE TABLE 決め AS SELECT n, 0 AS 段, (SELECT printf('%012d%012d', si, pi) FROM 当たり x WHERE x.n = h.n ORDER BY si, pi LIMIT 1) AS 順,
    (SELECT 語 FROM 当たり x WHERE x.n = h.n ORDER BY si DESC, pi DESC LIMIT 1) AS 語 FROM 当たり h GROUP BY n
  UNION ALL SELECT n, 1, printf('%012d', min(i)), '今は決めない' FROM 候補 WHERE n NOT IN (SELECT n FROM 当たり) GROUP BY n;
CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', CASE WHEN EXISTS (SELECT 1 FROM 外れ) THEN 'null' ELSE (SELECT json_group_array(json_array(n, 語) ORDER BY 段, 順, n) FROM 決め) END;
