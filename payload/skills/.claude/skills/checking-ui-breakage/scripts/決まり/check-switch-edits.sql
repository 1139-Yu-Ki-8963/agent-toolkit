-- make-switch.js が、書き換えた全文を書く前に、決まった行(書き換える範囲の行と、挿し込む行)のほかが 1 行も変わっていないことを、元の全文と行で突き合わせて確かめる決まり
-- 入力: 元と後(全文の行の配列)、直し([{ 始, 終, 字 }]。始と終は元の全文の中の位置)。字の位置と SQL の字の数がそろうように、呼ぶ側が NUL とサロゲートを 1 単位ずつ別の字に替えて渡す
CREATE TABLE 要る入力(名前 TEXT);
-- 頭 は、その行が始まる位置
CREATE TABLE 元の行 AS SELECT v.key AS k, v.value AS s, COALESCE(sum(length(v.value) + 1) OVER (ORDER BY v.key ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS 頭 FROM ファイル f, json_each(f.中身) v WHERE f.名前 = '元';
CREATE TABLE 後の行(n INTEGER PRIMARY KEY, s TEXT);
INSERT INTO 後の行 SELECT v.key + 1, v.value FROM ファイル f, json_each(f.中身) v WHERE f.名前 = '後';
CREATE TABLE 指定 AS SELECT v.key AS m, v.value ->> '$."始"' AS p, v.value ->> '$."終"' AS q, v.value ->> '$."字"' AS t FROM ファイル f, json_each(f.中身) v WHERE f.名前 = '直し';
-- 行の頭の位置で、改行で終わる字を追加する直しは、行の挿し込み。ほかは、始の行から終の行までの書き換え
CREATE TABLE 当たる行 AS SELECT m, p, q, t, p = q AND substr(t, -1) = char(10) AND EXISTS (SELECT 1 FROM 元の行 WHERE 頭 = p) AS 挿す,
  (SELECT max(k) FROM 元の行 WHERE 頭 <= p) AS 始, (SELECT max(k) FROM 元の行 WHERE 頭 <= max(p, q - 1)) AS 終 FROM 指定;
CREATE TABLE 下書き AS SELECT m, 始, iif(挿す, 始, 終) AS 終, 挿す, iif(挿す, substr(t, 1, length(t) - 1), substr(a.s, 1, p - a.頭) || t || substr(b.s, q - b.頭 + 1)) AS 字
  FROM 当たる行 d JOIN 元の行 a ON a.k = d.始 JOIN 元の行 b ON b.k = d.終;
CREATE TABLE 字の行 AS WITH RECURSIVE r(m, i, s, 残り) AS (SELECT m, -1, '', 字 || char(10) FROM 下書き
  UNION ALL SELECT m, i + 1, substr(残り, 1, instr(残り, char(10)) - 1), substr(残り, instr(残り, char(10)) + 1) FROM r WHERE 残り <> '') SELECT m, i, s FROM r WHERE i >= 0;
-- 同じ行への同じ種類の直しは、最後の 1 件が効く
CREATE TABLE 直し AS SELECT 始, 終, 挿す, max(m) AS 番 FROM 下書き GROUP BY 1, 3;
-- 前の範囲に入る直しは、効かない
CREATE TABLE 範囲 AS WITH RECURSIVE r(始, 終) AS (SELECT * FROM (SELECT 始, 終 FROM 直し WHERE NOT 挿す ORDER BY 始 LIMIT 1)
  UNION ALL SELECT d.始, d.終 FROM r JOIN 直し d ON d.始 = (SELECT min(x.始) FROM 直し x WHERE NOT x.挿す AND x.始 > r.終) AND NOT d.挿す) SELECT * FROM r;
CREATE TABLE あるべき行 AS SELECT row_number() OVER (ORDER BY k, 種, m) AS n, k, 種, s FROM (
  SELECT d.始 AS k, 1 - d.挿す AS 種, v.i AS m, v.s AS s FROM 直し d JOIN 字の行 v ON v.m = d.番 WHERE iif(挿す, NOT EXISTS (SELECT 1 FROM 範囲 r WHERE d.始 > r.始 AND d.始 <= r.終), 始 IN (SELECT 始 FROM 範囲))
  UNION ALL SELECT k, 2, 0, s FROM 元の行 WHERE NOT EXISTS (SELECT 1 FROM 範囲 r WHERE k BETWEEN r.始 AND r.終));
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '全文', COALESCE(
  (SELECT '元の ' || (k + 1) || ' 行目の付近が決まった行と違う(' || CASE 種 WHEN 0 THEN '追加した行が違う' WHEN 1 THEN '書き換えた行が違う' ELSE '決まっていない行が変わった' END || ')' FROM あるべき行 a LEFT JOIN 後の行 b USING (n) WHERE a.s IS NOT b.s ORDER BY n LIMIT 1),
  '書き換えた全文に、決まった行のほかの行がある'), '切り替えの組み込みの決まりを確かめる', 2
  WHERE EXISTS (SELECT 1 FROM あるべき行 a FULL JOIN 後の行 b USING (n) WHERE a.s IS NOT b.s);
