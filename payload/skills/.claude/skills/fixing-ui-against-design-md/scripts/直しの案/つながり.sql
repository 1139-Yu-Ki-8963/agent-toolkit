-- 先に: 直しの組.sql
-- 先に: 案.sql
-- 先に: まとめた組.sql
-- 直しの案と直しの組が、選んだ指摘のすべての番号と変更を持つかを確かめる。入力: 囲み([{b, a, 足: [増えた class], 消: [減った class], だけ: 囲みだけの変更か}])
CREATE TABLE 囲 AS SELECT x.value ->> 'b' AS b, x.value ->> 'a' AS a, x.value -> '足' AS 足, json_array_length(x.value, '$.消') = 0 AND x.value ->> 'だけ' AND x.value ->> 'b' <> x.value ->> 'a' AS だけ FROM 入, json_each(j) x WHERE 名 = '囲み';
-- class のない囲みを足す変更と、囲みを消す変更は、囲みだけを足す変更に数えない
CREATE TABLE 開き AS SELECT s, lower(分ける(substr(t.value, 2), '\b') ->> 0) AS 名, t.value REGEXP '\s[cC][lL][aA][sS][sS](?:[nN][aA][mM][eE])?\s*=' AS 有, count(*) AS 数 FROM (SELECT b AS s FROM 囲 UNION SELECT a FROM 囲), json_each(全部の語('<(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])\b[^>]*>', s)) t GROUP BY 1, 2, 3;
UPDATE 囲 SET だけ = 0 WHERE (SELECT total(数) FROM 開き WHERE s = a) < (SELECT total(数) FROM 開き WHERE s = b) OR EXISTS (SELECT 1 FROM 開き x WHERE x.s = a AND NOT 有 AND 数 > ifnull((SELECT 数 FROM 開き y WHERE y.s = b AND y.名 = x.名 AND NOT y.有), 0));
CREATE TABLE 変更の囲み AS SELECT n, c, file, だけ, 足 FROM 変更 JOIN 囲 ON b = before AND a = after;
-- 番号の選んだ案が、すべて直しの組に書かれているか。査読のあとに中身を変えた番号は、案と違ってよい
CREATE TABLE 全部書けた AS SELECT n FROM (SELECT DISTINCT n FROM 組の番号) m WHERE n IN (SELECT n FROM 書直) OR (NOT EXISTS (SELECT 1 FROM 変更 v WHERE v.n = m.n AND NOT EXISTS (SELECT 1 FROM 書けた w WHERE w.n = v.n AND w.c = v.c))
  AND NOT EXISTS (SELECT 1 FROM 指摘 x WHERE x.n = m.n AND x.kind = 'insert' AND NOT EXISTS (SELECT 1 FROM 同じ JOIN 組 USING (fi) JOIN 組の番号 b USING (fi, k) WHERE 同じ.file = x.x ->> 'file' AND b.n = x.n AND 組.kind = 'insert' AND ins = ifnull(x.x ->> 'insert_after', '') AND 組.after = x.after)));
CREATE TABLE 足りない AS SELECT n, c FROM 変更 v WHERE c > 0 AND n IN (SELECT n FROM 直す) AND n NOT IN (SELECT n FROM 未決) AND n NOT IN (SELECT n FROM 書直) AND NOT EXISTS (SELECT 1 FROM 書けた w WHERE w.n = v.n AND w.c = v.c);
-- ほかの番号が同じ class の囲みを足す変更は、書かなくてよい。囲みの閉じるタグだけを足す変更は、同じ番号の、開くタグを足す変更の class で見る
DELETE FROM 足りない WHERE (n, c) IN (SELECT v.n, v.c FROM (SELECT n, c, file, iif(足 <> '[]', 足, (SELECT json_group_array(k.value) FROM 変更の囲み o, json_each(o.足) k WHERE o.n = v.n AND o.だけ)) AS 足 FROM 変更の囲み v WHERE だけ) v
  JOIN 同じ USING (file) JOIN 組の番号 b ON b.fi = 同じ.fi AND b.n = v.n JOIN 組 e ON e.fi = b.fi AND e.k = b.k JOIN 囲 ON 囲.b = e.before AND 囲.a = e.after JOIN 組の番号 m ON m.fi = b.fi AND m.k = b.k AND m.n <> v.n
  WHERE v.足 <> '[]' AND m.n NOT IN (SELECT n FROM 未決) AND m.n IN (SELECT n FROM 全部書けた) AND NOT EXISTS (SELECT 1 FROM json_each(v.足) k WHERE k.value NOT IN (SELECT value FROM json_each(囲.足)) OR k.value NOT IN (SELECT x.value FROM 変更の囲み p, json_each(p.足) x WHERE p.n = m.n)));
-- 後に: 後始末.sql
-- 後に: つながりの問題.sql
