-- 変更が直しの組に書かれているかを決める。直しの組.sql、案.sql のあとに流す。表 書けた(n, c, fi, k)を作る
-- 文を指定の並びに分ける。属性は「名前=値」、class は 1 語ずつ、style の値と属性の外は、!important、「名前:値」、残りの語の順
CREATE TABLE 文(s TEXT PRIMARY KEY);
CREATE TABLE 指定(s, i, u); CREATE INDEX 指定のi ON 指定(s, i);
CREATE VIEW 区切り(s, g, m, v) AS SELECT s, p.key / 4, p.key % 4, p.value FROM 文, json_each(分ける(s, '(?<![\w-])([\w-]+)=(?:"([^"]*)"|''([^'']*)'')')) p WHERE s NOT IN (SELECT s FROM 指定);
CREATE VIEW 指定を読む(s, i, u) AS WITH 属性(s, g, 名, 値) AS MATERIALIZED (SELECT s, g, max(v) FILTER (WHERE m = 1), max(v) FILTER (WHERE m > 1) FROM 区切り WHERE m > 0 GROUP BY s, g),
  宣(s, g, t) AS MATERIALIZED (SELECT s, 2 * g, v FROM 区切り WHERE m = 0 UNION ALL SELECT s, 2 * g + 1, 値 FROM 属性 WHERE 名 = 'style'),
  組分け(s, g, q, m, v) AS MATERIALIZED (SELECT s, g, p.key / 3, p.key % 3, p.value FROM 宣, json_each(分ける(replace(t, '!important', ' '), '([\w-]+)\s*:\s*["'']?([^;,{}<>"''\n!]+)["'']?')) p),
  全(s, g, r, a, b, u) AS (SELECT s, g, 0, key, 0, value FROM 宣, json_each(全部の語('!important', t))
    UNION ALL SELECT s, g, 1, q, 0, max(v) FILTER (WHERE m = 1) || ':' || そろえ(max(v) FILTER (WHERE m = 2)) FROM 組分け WHERE m > 0 GROUP BY s, g, q
    UNION ALL SELECT s, g, 2, q, w.key, w.value FROM 組分け, json_each(分ける(v, '[\s;,<>"''{}()[\]]+')) w WHERE m = 0 AND w.value <> ''
    UNION ALL SELECT s, 2 * g + 1, 0, w.key, 0, w.value FROM 属性, json_each(分ける(値, '\s+')) w WHERE 名 IN ('class', 'className') AND w.value <> ''
    UNION ALL SELECT s, 2 * g + 1, 0, 0, 0, 名 || '=' || 値 FROM 属性 WHERE 名 NOT IN ('class', 'className', 'style'))
  SELECT s, row_number() OVER (PARTITION BY s ORDER BY g, r, a, b), u FROM 全;
-- 前の文 a から後の文 b への、指定の個数の増減
CREATE TABLE 対(a, b, PRIMARY KEY (a, b)); CREATE TABLE 差(a, b, u, d); CREATE INDEX 差のa ON 差(a, b, u);
CREATE VIEW 差を数える AS SELECT a, b, u, sum(d) AS d FROM (SELECT a, b, u, 1 AS d FROM 対 JOIN 指定 ON s = b UNION ALL SELECT a, b, u, -1 FROM 対 JOIN 指定 ON s = a) GROUP BY a, b, u;
-- p の指定が、同じ順で q の中にあるか
CREATE TABLE 並(p, q);
CREATE VIEW 順に含む(p, q) AS WITH RECURSIVE r(p, q, i, 所) AS (SELECT DISTINCT p, q, 0, 0 FROM 並 UNION ALL SELECT p, q, r.i + 1, (SELECT min(d.i) FROM 指定 d WHERE d.s = q AND d.i > 所 AND d.u = n.u) FROM r JOIN 指定 n ON n.s = p AND n.i = r.i + 1 WHERE 所 IS NOT NULL)
  SELECT p, q FROM r WHERE 所 IS NOT NULL AND i = (SELECT count(*) FROM 指定 WHERE s = p);
CREATE VIEW 名(u, 名) AS SELECT DISTINCT u, json_extract(分ける(u, '^([\w-]+)[:=]'), '$[1]') FROM 指定;
-- 字下げだけの違いを、別の文としない。位置は、行頭の空白を除いた並びの中で決める
CREATE TABLE 平 AS SELECT s, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '(?<![^\n])[^\S\n]+'))) AS f FROM (SELECT before AS s FROM 変更 UNION SELECT after FROM 変更 UNION SELECT quote FROM 組 UNION SELECT before FROM 組 UNION SELECT after FROM 組 UNION SELECT replace(全文(path), char(13, 10), char(10)) FROM 頁);
CREATE UNIQUE INDEX 平のs ON 平(s);
CREATE TABLE 平頁 AS SELECT fi, f AS t FROM 頁 JOIN 平 ON s = replace(全文(path), char(13, 10), char(10));
-- 番号 n を持つ組 e と、同じファイルの変更 c
CREATE TABLE 候補 AS SELECT v.n, v.c, e.fi, e.k, v.before AS vb, v.after AS va, v.occ AS vo, e.quote, e.before AS eb, e.after AS ea, e.occ AS eo, e.numbers
  FROM 変更 v JOIN 同じ USING (file) JOIN 組の番号 b ON b.fi = 同じ.fi AND b.n = v.n JOIN 組 e ON e.fi = b.fi AND e.k = b.k WHERE e.kind <> 'insert';
CREATE TABLE 書けた AS SELECT n, c, fi, k FROM 候補 WHERE eb = vb AND ea = va AND (c = 0 OR (quote = vb AND eo = vo));
CREATE TABLE 残り AS SELECT * FROM 候補 h WHERE EXISTS (SELECT 1 FROM 組の番号 b WHERE b.fi = h.fi AND b.k = h.k AND b.n <> h.n);
CREATE TABLE 所 AS WITH RECURSIVE q(fi, q) AS (SELECT fi, f FROM 残り JOIN 平 ON s IN (vb, quote, eb) WHERE f <> ''), r(fi, q, i, a) AS (SELECT fi, q, 1, instr(t, q) FROM (SELECT DISTINCT * FROM q) JOIN 平頁 USING (fi) WHERE instr(t, q) > 0
    UNION ALL SELECT fi, q, i + 1, a + instr(substr(t, a + 1), q) FROM r JOIN 平頁 USING (fi) WHERE instr(substr(t, a + 1), q) > 0)
  SELECT fi, q, i, a, a + length(q) AS z FROM r;
CREATE INDEX 所のq ON 所(fi, q, i);
-- 組の範囲(ra〜rz)と、その中に入る変更の範囲(ca〜cz)
CREATE TABLE 範囲 AS SELECT * FROM (SELECT h.*, fv.f AS fb, fa.f AS fa, fe.f AS fe, v.a AS ca, v.z AS cz, (SELECT min(b.a) FROM 所 b JOIN 平 p ON p.s = h.eb AND b.q = p.f WHERE b.fi = h.fi AND b.a < q.z AND q.a < b.z) AS ra, (SELECT length(f) FROM 平 WHERE s = h.eb) AS rl
    FROM 残り h JOIN 平 fv ON fv.s = vb JOIN 平 fa ON fa.s = va JOIN 平 fe ON fe.s = ea JOIN 平 fq ON fq.s = quote JOIN 所 q ON q.fi = h.fi AND q.q = fq.f AND q.i = eo JOIN 所 v ON v.fi = h.fi AND v.q = fv.f AND v.i = vo) WHERE ca >= ra AND cz <= ra + rl;
-- 組の範囲に入る変更が 2 件以上あるときは、すべてを当てた文と、組の後の文を比べる。引用符の種類の違いは、別の指定に数えない
CREATE TABLE 当てた文 AS SELECT n, fi, k, replace(replace(substr(t, ra, rl), '''', '"'), '`', '"') AS 前, replace(replace(fe, '''', '"'), '`', '"') AS 後,
    replace(replace(group_concat(substr(t, 始, ca - 始) || fa, '' ORDER BY ca) || substr(t, max(cz), ra + rl - max(cz)), '''', '"'), '`', '"') AS 望, json_group_array(fb) AS 前々, json_group_array(fa) AS 後々
  FROM (SELECT *, ifnull(lag(cz) OVER w, ra) AS 始 FROM 範囲 WINDOW w AS (PARTITION BY n, fi, k ORDER BY ca, c)) JOIN 平頁 USING (fi) GROUP BY n, fi, k HAVING count(*) > 1 AND min(ca >= 始);
INSERT OR IGNORE INTO 文 SELECT before FROM 変更 UNION SELECT after FROM 変更 UNION SELECT before FROM 指摘 UNION SELECT after FROM 指摘 UNION SELECT eb FROM 残り UNION SELECT ea FROM 残り UNION SELECT 前 FROM 当てた文 UNION SELECT 後 FROM 当てた文 UNION SELECT 望 FROM 当てた文
  UNION SELECT replace(replace(x.value, '''', '"'), '`', '"') FROM 当てた文, json_each(前々) x UNION SELECT replace(replace(x.value, '''', '"'), '`', '"') FROM 当てた文, json_each(後々) x;
INSERT INTO 指定 SELECT * FROM 指定を読む;
INSERT OR IGNORE INTO 対 SELECT vb, va FROM 残り UNION SELECT eb, ea FROM 残り UNION SELECT before, after FROM 指摘 UNION SELECT 前, 後 FROM 当てた文 UNION SELECT 前, 望 FROM 当てた文;
INSERT INTO 差 SELECT * FROM 差を数える;
INSERT INTO 並 SELECT 望, 後 FROM 当てた文 UNION SELECT va, ea FROM 範囲;
CREATE TABLE 順 AS SELECT * FROM 順に含む;
-- 動かした指定が元の位置と新しい位置の両方に残る組を見つけるため、変更が触れた指定は、増減なしのときも数を見る
INSERT INTO 書けた SELECT r.n, r.c, r.fi, r.k FROM 範囲 r JOIN 当てた文 a USING (n, fi, k) JOIN 順 ON p = 望 AND q = 後
  WHERE NOT EXISTS (SELECT 1 FROM 差 w LEFT JOIN 差 g ON g.a = 前 AND g.b = 後 AND g.u = w.u WHERE w.a = 前 AND w.b = 望 AND CASE WHEN w.d > 0 THEN ifnull(g.d, 0) < w.d WHEN w.d < 0 THEN ifnull(g.d, 0) > w.d
    ELSE ifnull(g.d, 0) <> 0 AND w.u IN (SELECT u FROM 指定 WHERE s IN (SELECT replace(replace(x.value, '''', '"'), '`', '"') FROM json_each(前々) x UNION SELECT replace(replace(x.value, '''', '"'), '`', '"') FROM json_each(後々) x)) END);
-- 組に入るほかの番号の指摘が足す指定
CREATE TABLE 他の指定 AS SELECT DISTINCT r.n, r.fi, r.k, u FROM 範囲 r JOIN 組の番号 b ON b.fi = r.fi AND b.k = r.k AND b.n <> r.n JOIN 指摘 x ON x.n = b.n JOIN 差 ON a = x.before AND 差.b = x.after AND d > 0;
INSERT INTO 書けた SELECT r.n, r.c, r.fi, r.k FROM 範囲 r WHERE CASE WHEN EXISTS (SELECT 1 FROM 差 WHERE a = vb AND b = va AND d <> 0)
  THEN NOT EXISTS (SELECT 1 FROM 差 w LEFT JOIN 差 g ON g.a = eb AND g.b = ea AND g.u = w.u WHERE w.a = vb AND w.b = va AND CASE
    WHEN w.d > 0 THEN ifnull(g.d, 0) < w.d AND NOT EXISTS (SELECT 1 FROM 他の指定 o JOIN 名 oa ON oa.u = o.u JOIN 名 wa ON wa.u = w.u AND wa.名 = oa.名 JOIN 指定 z ON z.s = ea AND z.u = o.u WHERE o.n = r.n AND o.fi = r.fi AND o.k = r.k)
    WHEN w.d < 0 THEN ifnull(g.d, 0) > w.d AND w.u NOT IN (SELECT u FROM 他の指定 o WHERE o.n = r.n AND o.fi = r.fi AND o.k = r.k) END)
  ELSE EXISTS (SELECT 1 FROM 順 WHERE p = va AND q = ea) END;
