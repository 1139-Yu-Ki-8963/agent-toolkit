-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる
-- ■ つながり.sql
-- 先に: まとめ.sql/直しの組.sql
-- 先に: まとめ.sql/案.sql
-- 先に: まとめ.sql/まとめた組.sql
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
-- 後に: まとめ.sql/後始末.sql
-- 後に: まとめ.sql/つながりの問題.sql
-- ■ つながりの問題.sql
CREATE TABLE 行(行 TEXT);
CREATE TABLE 置き AS SELECT n, fi AS 所 FROM 直 UNION ALL SELECT u.value ->> 'number', '未決' FROM 案, json_each(j, '$.unresolved') u;
CREATE VIEW 並べた(名, 案の, 選の) AS SELECT 'skip', (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(案.j, '$.skip'))), (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT s.value ->> 'number' AS value FROM json_each(選.j, '$.skip') s)) FROM 案, 選
  UNION ALL SELECT 'no_recommended', (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(案.j, '$.no_recommended'))), (SELECT group_concat(value, '、' ORDER BY value) FROM (SELECT DISTINCT value FROM json_each(選.j, '$.no_recommended'))) FROM 案, 選;
INSERT INTO 行
  SELECT 'files[' || fi || '].fixes[' || i || '].number: 番号 ' || n || ' が、直しの組の json ' || 先 || ' のどの組の numbers にもない(直し方: 直しの組の numbers に番号を入れるか、fixes の番号を直しの組の番号にそろえる)' FROM 直 JOIN 頁 USING (fi) WHERE (fi, n) NOT IN (SELECT fi, n FROM 組の番号)
  UNION ALL SELECT 'skip_rows[' || r.key || '].number: number が skip の番号でない(直し方: 直さない指摘の番号を書く)' FROM 案, json_each(j, '$.skip_rows') r WHERE r.value ->> 'number' NOT IN (SELECT value FROM json_each(j, '$.skip'))
  -- 変更の組が 2 つ以上のファイルにまたがる指摘は、ファイルごとに 1 回ずつ files の fixes に入る
  UNION ALL SELECT '番号 ' || n || ': 選んだ指摘の直す番号が、files の fixes(' || count(所) FILTER (WHERE 所 <> '未決') || ' 回)と unresolved(' || count(所) FILTER (WHERE 所 = '未決') || ' 回)に入った回数が決まりと違う(直し方: 直す番号を、files の fixes にファイルごとに 1 回ずつ入れるか、unresolved に 1 回だけ入れる(両方には入れない))'
    FROM 直す LEFT JOIN 置き USING (n) GROUP BY n HAVING count(所) = 0 OR count(DISTINCT 所) < count(所) OR (count(所) > 1 AND total(所 = '未決') > 0)
  UNION ALL SELECT DISTINCT '番号 ' || n || ': 選んだ指摘の直す番号にない番号が、files の fixes か unresolved にある(直し方: 選んだ指摘の直す番号だけを入れる)' FROM 置き WHERE n NOT IN (SELECT n FROM 直す)
  UNION ALL SELECT 名 || ': ' || 名 || '(' || ifnull(案の, 'なし') || ')が、選んだ指摘の' || iif(名 = 'skip', '直さない番号', ' no_recommended') || '(' || ifnull(選の, 'なし') || ')と違う(直し方: ' || 名 || ' を、選んだ指摘の' || iif(名 = 'skip', '直さない番号', ' no_recommended ') || 'にする)' FROM 並べた WHERE 案の IS NOT 選の
  UNION ALL SELECT 'skip_rows: 直さない番号 ' || (s.value ->> 'number') || ' の行がない(直し方: 直さない指摘ごとに、番号、規則、理由の行を入れる)' FROM 選, 案, json_each(選.j, '$.skip') s WHERE s.value ->> 'number' NOT IN (SELECT r.value ->> 'number' FROM json_each(案.j, '$.skip_rows') r)
  UNION ALL SELECT iif(n IN (SELECT n FROM 未決), 'files[' || fi || '].edits: 番号 ' || n || ' は unresolved にあるのに、直しの組の json ' || 先 || ' に書いてある(直し方: 変更の組を書けない指摘は、どのファイルの直しの組にも入れない(unresolved の指摘は、直しの組から除く))',
      'files[' || fi || '].fixes: 直しの組の json ' || 先 || ' の番号 ' || n || ' が、そのファイルの fixes にない(直し方: そのファイルで直した番号ごとに、fixes に {number, line, change} を 1 件入れる)') FROM 組の番号 JOIN 頁 USING (fi) WHERE n IN (SELECT n FROM 未決) OR (fi, n) NOT IN (SELECT fi, n FROM 直)
  UNION ALL SELECT '番号 ' || n || ': 変更の組の ' || file || ' の変更(直す前「' || substr(before, 1, 40) || '」)が、files の直しの組に書かれていない(直し方: ' || file || ' の直しの組に、numbers に ' || n || ' を持ち、quote と before が変更の before、occurrence が変更の occurrence、after が変更の after の置き換えの組を追加する。書けない変更があるときは、この指摘を unresolved に入れ、どのファイルの直しの組にも入れない。同じ箇所をほかの指摘も直すときは、numbers に番号をまとめた組の before に変更の before を含め、after に変更が追加する指定をすべて持たせ、変更が消す指定を残さない。)'
    FROM 足りない JOIN 変更 USING (n, c) WHERE (n, c) NOT IN (SELECT n, c FROM 後始末でよい)
  -- 査読のあとに中身を変えた番号は、変えた直しに合わせた見た目の文を持つ
  UNION ALL SELECT 'looks.' || l.key || ': 直したあとの見た目が、選んだ指摘の looks と違うか、直しの案にない(直し方: 直しの案の looks に、番号 ' || l.key || ' の見た目として「' || l.value || '」を書く)' FROM 案, 選, json_each(選.j, '$.looks') l
    WHERE CAST(l.key AS INTEGER) IN (SELECT n FROM 直す) AND CAST(l.key AS INTEGER) NOT IN (SELECT n FROM 未決) AND iif(CAST(l.key AS INTEGER) IN (SELECT n FROM 書直), 空か(案.j ->> ('$.looks."' || l.key || '"')), 案.j ->> ('$.looks."' || l.key || '"') IS NOT l.value);
CREATE VIEW 問題 AS SELECT '直しの案' AS 場所, 行 AS 理由, '行の直し方のとおりに直す' AS 直し方, 1 AS 終了 FROM 行;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止め', json_object('終了', 1, '理由', '直しの案.json が確かめに合わない(' || count(*) || ' 件)。', '次', '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。') FROM 行 HAVING count(*) > 0;
-- ■ まとめた組.sql
-- 変更が直しの組に書かれているかを決める。まとめ.sql/直しの組.sql、まとめ.sql/案.sql のあとに流す。表 書けた(n, c, fi, k)を作る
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
-- ■ 囲み.sql
-- 先に: まとめ.sql/直しの組.sql
-- 先に: まとめ.sql/案.sql
-- 先に: まとめ.sql/当てた中身.sql
-- 2 件以上の指摘の直しにより、同じ class の囲みが入れ子になるかを、共通の決まり 決まり/まとめ.sql/囲みの差.sql で数えるための対(b と a)を出す。入力: 単([{fi, n, 後}]。指摘 1 件の直しだけを当てた中身)、増([{fi, n, 入れ子: [その中身で増えた入れ子の class]}])、入れ子([{fi, 入れ子: [増えた入れ子の class]}])
INSERT OR IGNORE INTO 元の字 SELECT x.value ->> '後' FROM ファイル, json_each(中身) x JOIN 見る種類 v ON v.fi = x.value ->> 'fi' AND v.型 WHERE 名前 = '単';
CREATE TABLE 空 AS SELECT * FROM 空にした;
CREATE TABLE 前後 AS SELECT 中.fi, ifnull(a.t, 前) AS 前, ifnull(b.t, 後) AS 後 FROM 中 JOIN 見る種類 v USING (fi) LEFT JOIN 空 a ON a.s = 前 AND 型 LEFT JOIN 空 b ON b.s = 後 AND 型 WHERE タグ;
CREATE TABLE 単 AS SELECT x.value ->> 'fi' AS fi, x.value ->> 'n' AS n, ifnull(t, x.value ->> '後') AS 後 FROM ファイル, json_each(中身) x JOIN 見る種類 v ON v.fi = x.value ->> 'fi' LEFT JOIN 空 ON s = x.value ->> '後' AND 型 WHERE 名前 = '単';
-- 指摘 1 件の直し。ほかの番号とまとめた組に入る指摘は、選んだ案の、このファイルの変更だけを当てる。前の文が空の変更は、当てる位置が決まらないので、当てない
CREATE TABLE 番号 AS SELECT DISTINCT fi, n FROM 組の番号 WHERE fi IN (SELECT fi FROM 前後) AND fi IN (SELECT fi FROM 組の番号 GROUP BY fi HAVING count(DISTINCT n) > 1);
CREATE TABLE 一件 AS SELECT fi, n, CASE WHEN n IN (SELECT n FROM 書直) OR n NOT IN (SELECT n FROM 指摘) OR NOT EXISTS (SELECT 1 FROM 組の番号 b JOIN 組 e USING (fi, k) WHERE b.fi = 番号.fi AND b.n = 番号.n AND json_array_length(numbers) > 1)
  THEN (SELECT json_group_array(json(iif(e.kind = 'insert', json_object('numbers', json(numbers), 'kind', 'insert', 'insert_after', ins, 'after', e.after), json_object('numbers', json(numbers), 'quote', quote, 'occurrence', occ, 'before', e.before, 'after', e.after))) ORDER BY e.k) FROM 組の番号 b JOIN 組 e USING (fi, k) WHERE b.fi = 番号.fi AND b.n = 番号.n AND json_array_length(numbers) = 1)
  ELSE (SELECT iif(min(v.before <> ''), json_group_array(json_object('numbers', json_array(v.n), 'quote', v.before, 'occurrence', v.occ, 'before', v.before, 'after', v.after) ORDER BY c), '[]') FROM 変更 v JOIN 同じ USING (file) WHERE 同じ.fi = 番号.fi AND v.n = 番号.n) END AS 組 FROM 番号;
-- 直したあとと、1 件ずつ当てた中身の入れ子の数の差を、つないだ文どうしの差にする。間には、開いたままの囲みを閉じるタグを置く
-- 閉じるタグは、文にある囲みの開くタグの数だけ置く
CREATE TABLE 間 AS WITH RECURSIVE 数(n) AS (SELECT ifnull(max(json_array_length(全部の語('<(?:[dD][iI][vV]|[sS][eE][cC][tT][iI][oO][nN]|[aA][rR][tT][iI][cC][lL][eE])\b', s))), 0) FROM (SELECT 前 AS s FROM 前後 UNION ALL SELECT 後 FROM 前後 UNION ALL SELECT 後 FROM 単)), r(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM r, 数 WHERE i < n) SELECT group_concat('</div></section></article>', '') AS t FROM r;
CREATE TABLE 名 AS SELECT x.value ->> 'fi' AS fi, k.value AS 名 FROM ファイル, json_each(中身) x, json_each(x.value, '$.入れ子') k WHERE 名前 = '入れ子';
CREATE TABLE 増 AS SELECT x.value ->> 'fi' AS fi, x.value ->> 'n' AS n, k.value AS 名 FROM ファイル, json_each(中身) x, json_each(x.value, '$.入れ子') k WHERE 名前 = '増';
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS SELECT '前後', json_group_array(json_object('fi', fi, 'b', 前, 'a', 後)) FROM 前後 WHERE fi IN (SELECT fi FROM 番号)
  UNION ALL SELECT '一件', json_group_array(json_object('fi', fi, 'n', n, '組', json(組))) FROM 一件 WHERE 組 <> '[]' AND fi IN (SELECT fi FROM 名)
  UNION ALL SELECT '単', json_group_array(json_object('fi', fi, 'n', n, 'b', 前, 'a', 単.後)) FROM 単 JOIN 前後 USING (fi)
  UNION ALL SELECT '比べ', json_group_array(json_object('fi', fi, '名', 名, 'b', 前 || t || b, 'a', 後 || t || a)) FROM (SELECT 名.fi, 名.名, 前, 前後.後, t, ifnull(group_concat(単.後, t), '') AS b, ifnull(group_concat(iif(単.n IS NULL, NULL, 前), t), '') AS a
    FROM 名 JOIN 前後 USING (fi), 間 LEFT JOIN 増 ON 増.fi = 名.fi AND 増.名 = 名.名 LEFT JOIN 単 ON 単.fi = 増.fi AND 単.n = 増.n GROUP BY 名.fi, 名.名);
-- ■ 当てた中身.sql
-- 直しを当てる前と後の中身のうち、当てて書けた物。まとめ.sql/直しの組.sql、まとめ.sql/案.sql のあとに流す。入力: 当て、書き方(../共通/assets/画面のファイルの書き方.json)
CREATE TABLE 種類 AS SELECT k.key AS 種, lower(e.value) AS 拡 FROM ファイル, json_each(中身, '$."画面のファイルの拡張子"') k, json_each(k.value) e WHERE 名前 = '書き方';
CREATE TABLE 当て AS SELECT x.value ->> 'fi' AS fi, 読み解く(x.value ->> '出力') AS 出, x.value ->> '前' AS 前, x.value ->> '後' AS 後, ifnull(lower(全部の語('[^\/](\.[^.\/]*)$', 頁.path) ->> 0), '') AS 拡, file, 先
  FROM ファイル, json_each(中身) x JOIN 頁 ON 頁.fi = x.value ->> 'fi' WHERE 名前 = '当て';
CREATE TABLE 中 AS SELECT * FROM 当て WHERE 出 ->> 'written' = 1;
CREATE VIEW 見る種類(fi, タグ, 型) AS SELECT fi, 拡 IN (SELECT 拡 FROM 種類 WHERE 種 IN ('マークアップ', '部品', 'テンプレート')), 拡 IN (SELECT 拡 FROM 種類 WHERE 種 = 'テンプレート') FROM 中;
-- テンプレートの区切りの中の「<」を、タグとして数えない。区切りの記号と改行は残し、ほかの字を空白にする
CREATE TABLE 区切り AS SELECT d.key AS i, d.value ->> 0 AS a, d.value ->> 1 AS b FROM ファイル, json_each(中身, '$."テンプレートの区切り"') d WHERE 名前 = '書き方';
CREATE TABLE 元の字(s TEXT PRIMARY KEY);
CREATE VIEW 空にした(s, t) AS SELECT s, (SELECT group_concat(CASE WHEN p.key % 2 = 0 THEN p.value ELSE (SELECT a || (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(substr(p.value, length(a) + 1, length(p.value) - length(a) - length(b)), '[^\n]'))) || b FROM 区切り WHERE substr(p.value, 1, length(a)) = a AND substr(p.value, -length(b)) = b ORDER BY i LIMIT 1) END, '' ORDER BY p.key)
  FROM json_each(分ける(s, (SELECT '(' || group_concat(逃がす(a) || '[\s\S]*?' || 逃がす(b), '|' ORDER BY i) || ')' FROM 区切り))) p) FROM 元の字;
INSERT OR IGNORE INTO 元の字 SELECT 前 FROM 中 JOIN 見る種類 USING (fi) WHERE 型 UNION SELECT 後 FROM 中 JOIN 見る種類 USING (fi) WHERE 型;
-- ■ 形.sql
-- step 3-2 の直しの案、選んだ指摘、直しの組を読み、形を確かめる。値: 一時(一時フォルダ)、参照(references/)
-- 問題の「理由」は、標準エラーに出す 1 行。出す物の「止め」({終了, 理由, 次})は、止まる理由の 1 つ目。ほかは、読んだ中身
CREATE TABLE 要る入力(名前 TEXT); INSERT INTO 要る入力 VALUES ('一時'), ('参照');
CREATE TABLE 読む物(順, 名, 形, 次, 要る);
INSERT INTO 読む物 VALUES (1, '直しの案', '直しの案', 'step 3-1 から', 1), (2, '選んだ指摘', '選んだ指摘', 'step 3-1 から', 1), (3, '直す前の文', '直す前の文', 'step 3-1 から', 0),
  (4, '選んだ指摘の中身', '選んだ指摘の中身', 'step 3-1 から', 0), (8, '査読/最初の直し', '最初の直し', 'step 3-2 から', 0);
CREATE VIEW 参照(r) AS SELECT 値 || '/' FROM 値 WHERE 名前 = '参照';
CREATE TABLE 読んだ AS SELECT x.*, 読み解く(全文(p)) AS j, CASE WHEN 読み解く(全文(p)) IS NOT NULL THEN 形の外れ(r || 形 || '.schema.json', p) END AS 外 FROM (SELECT 読む物.*, 道(値, 名 || '.json') AS p FROM 読む物, 値 WHERE 名前 = '一時') x, 参照 WHERE 要る OR 在るか(p);
CREATE TABLE 案の組 AS SELECT f.key AS fi, f.value ->> 'path' AS path, f.value ->> 'edits' AS p, 読み解く(全文(f.value ->> 'edits')) AS j,
    CASE WHEN 読み解く(全文(f.value ->> 'edits')) IS NOT NULL THEN 形の外れ(r || '直しの組.schema.json', f.value ->> 'edits') END AS 外
  FROM 読んだ, 参照, json_each(読んだ.j, '$.files') f WHERE 名 = '直しの案' AND json_type(読んだ.j, '$.files') = 'array' AND f.type = 'object' AND json_type(f.value, '$.edits') = 'text' AND NOT 空か(f.value ->> 'edits');
-- if と then を持つ形の「must match "then" schema」の行は、直す場所を指さないので除く
CREATE VIEW 外れ(順, 頭, l) AS WITH 全(順, 頭, l) AS (SELECT 順, '', value FROM 読んだ, json_each(外, '$.lines') UNION SELECT 7, 'files[' || fi || '].edits: 直しの組の json ' || p || ' の ', value FROM 案の組, json_each(外, '$.lines'))
  SELECT * FROM 全 a WHERE NOT l REGEXP 'must match "(?:then|else)" schema' OR NOT EXISTS (SELECT 1 FROM 全 b WHERE b.順 = a.順 AND b.頭 = a.頭 AND NOT b.l REGEXP 'must match "(?:then|else)" schema');
-- 「/files/0/status: 」を、直す欄を見つけやすい「files[0].status: 」にする
CREATE TABLE 行 AS SELECT DISTINCT iif(順 = 1, 7, 順) AS 順, 頭 || CASE WHEN 順 IN (1, 7) AND l GLOB '/*:*' THEN ifnull(nullif((SELECT group_concat(CASE WHEN k.value REGEXP '^\d+$' AND k.前 IS NOT 'looks' THEN '[' || k.value || ']' ELSE iif(k.key > 0, '.', '') || k.value END, '' ORDER BY k.key)
    FROM (SELECT key, value, lag(value) OVER (ORDER BY key) AS 前 FROM json_each(分ける(substr(l, 2, instr(l, ':') - 2), '/'))) k), ''), '直しの案.json の全体') || substr(l, instr(l, ':')) ELSE l END AS 行 FROM 外れ;
INSERT INTO 行 SELECT 7, k.value || ': 欄「' || k.value || '」がない(直し方: 欄「' || k.value || '」を配列にする(0 件のときは []))' FROM 読んだ, json_each('["skip","no_recommended","skip_rows"]') k WHERE 名 = '直しの案' AND json_type(j) IN ('object', 'array') AND json_type(j, '$.' || k.value) IS NULL;
INSERT INTO 行 SELECT 7, 'files[' || fi || '].edits: 直しの組の json ' || p || iif(在るか(p), ' を JSON として読めない(' || coalesce(JSONの誤り(p) || '。', '') || '直し方: 直しの組の配列を書く)', ' がない(直し方: 直しの組の json を書いたパスを書く)') FROM 案の組 WHERE j IS NULL;
CREATE TABLE 止(順, 終了, 理由, 次);
INSERT INTO 止 SELECT 順, 2, p || iif(在るか(p), ' を JSON として読めない' || coalesce('(' || JSONの誤り(p) || ')', '') || '。', ' がない。'), 次 || '、もう一度返事をする。' FROM 読んだ WHERE j IS NULL;
INSERT INTO 止 SELECT 順, 2, p || ' の中身が、形のファイル ' || 形 || '.schema.json に合わない(' || (SELECT count(*) || ' 件。' || min(l) FROM 外れ WHERE 外れ.順 = 読んだ.順) || ')。', 次 || '、もう一度返事をする。' FROM 読んだ WHERE 順 > 1 AND 外 ->> 'code' = 1;
INSERT INTO 止 SELECT iif(順 = 1, 5, 順), 127, p || ' の形の確かめを実行できない。', '理由の行が示す原因を除いてから、もう一度返事をする。' FROM (SELECT 順, p, 外 FROM 読んだ UNION ALL SELECT 6, p, 外 FROM 案の組) WHERE 外 ->> 'code' = 2;
INSERT INTO 止 SELECT 7, 1, '直しの案.json が確かめに合わない(' || count(*) || ' 件)。', '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。' FROM 行 WHERE 順 = 7 HAVING count(*) > 0;
CREATE VIEW 問題 AS SELECT '直しの案' AS 場所, 行 AS 理由, '行の直し方のとおりに直す' AS 直し方, (SELECT 終了 FROM 止 ORDER BY 順 LIMIT 1) AS 終了 FROM 行 WHERE 順 = (SELECT min(順) FROM 止);
CREATE VIEW 出す物(名前, 中身) AS SELECT 名, j FROM 読んだ
  UNION ALL SELECT '止め', (SELECT json_object('終了', 終了, '理由', 理由, '次', 次) FROM 止 ORDER BY 順 LIMIT 1) WHERE EXISTS (SELECT 1 FROM 止)
  UNION ALL SELECT '組', json_group_array(json_object('path', path, 'file', p, 'edits', json(j)) ORDER BY fi) FROM 案の組;
-- ■ 後始末.sql
-- 同じ規則の別の指摘の案が、同じ前の文に後始末(catch か finally)を違う作りで追加するので、書かなくてよい変更を、表 後始末でよい(n, c)にする。まとめ.sql/まとめた組.sql のあとに流す。表 足りない(n, c)の変更だけを見る
-- 使う案は、重さが「直す」の指摘、同じ重さなら番号の小さい指摘
CREATE TABLE 後候補 AS SELECT v.n, v.c, v.before AS cb, v.after AS ca, d.before AS db, d.after AS da, e.before AS eb, e.after AS ea FROM 足りない JOIN 変更 v USING (n, c) JOIN 指摘 mine ON mine.n = v.n
  JOIN 指摘 o ON o.n <> v.n AND o.規則 = mine.規則 AND o.n IN (SELECT n FROM 直す) AND o.n NOT IN (SELECT n FROM 未決) AND (o.重さ, o.n) < (mine.重さ, mine.n)
  JOIN 変更 d ON d.n = o.n AND d.file = v.file AND d.before = v.before AND d.occ = v.occ AND d.after <> v.after AND EXISTS (SELECT 1 FROM 書けた w WHERE w.n = d.n AND w.c = d.c)
  JOIN 同じ ON 同じ.file = v.file JOIN 組 e ON e.fi = 同じ.fi JOIN 組の番号 a ON a.fi = e.fi AND a.k = e.k AND a.n = v.n JOIN 組の番号 b ON b.fi = e.fi AND b.k = e.k AND b.n = o.n
  WHERE instr((SELECT f FROM 平 WHERE s = e.before), (SELECT f FROM 平 WHERE s = v.before)) > 0;
-- 正規表現の部品。字=文字列と正規表現(「//」をコメントの始まりと取り違えない)、中=つり合う括弧の中、項=「,」を持たない引数、矢=引数が 1 つ以下の矢印、波={ } の中
-- 入れ子の段の数に上限を置かないように、読む文にある入れ子の深さ(開きと閉じの差の、いちばん低い所からの高さ)だけ、部品を重ねる。.finally の書き換えは 1 つごとに 2 段を足す
CREATE TABLE 字 AS SELECT '"(?:[^"\\\n]|\\.)*"|''(?:[^''\\\n]|\\.)*''|`(?:[^`\\]|\\.)*`|(?<=(?:(?<![^\n])|=>|[=(,:[!&|?{};]|\breturn)[ \t]*)\/(?![\/*])(?:[^\/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/' AS t;
CREATE VIEW 高さ(s, 高) AS SELECT s, max(和 - 底) FROM (SELECT s, i, 和, min(和) OVER (PARTITION BY s ORDER BY i ROWS UNBOUNDED PRECEDING) AS 底 FROM (SELECT s, i, sum(d) OVER (PARTITION BY s ORDER BY i) AS 和 FROM (SELECT s, -1 AS i, 0 AS d FROM 数える文 UNION ALL SELECT s, b.key, iif(b.value IN ('(', '[', '{'), 1, -1) FROM 数える文, json_each(全部の語(種, s)) b))) GROUP BY s;
CREATE TABLE 数える文 AS WITH 元(s) AS (SELECT cb FROM 後候補 UNION SELECT ca FROM 後候補 UNION SELECT db FROM 後候補 UNION SELECT da FROM 後候補 UNION SELECT eb FROM 後候補 UNION SELECT ea FROM 後候補)
  SELECT (SELECT group_concat(value, '_' ORDER BY key) FROM json_each(分ける(s, t || '|\/\*[\s\S]*?\*\/|\/\/[^\n]*'))) AS s, '[(){}[\]]' AS 種 FROM 元, 字;
CREATE TABLE 深さ AS SELECT max(ifnull(max(高), 0) + 2 * (SELECT ifnull(max(json_array_length(分ける(s, '\.(?:finally|then)\b'))), 0) FROM 数える文), 2) AS 段 FROM 高さ;
CREATE TABLE 形 AS WITH RECURSIVE
  中(i, t) AS (SELECT 0, '(?:' || t || '|[^(){}[\]"''`])*' FROM 字 UNION ALL SELECT i + 1, '(?:' || 字.t || '|[^(){}[\]"''`]|[([{]' || 中.t || '[)\]}])*' FROM 中, 字, 深さ WHERE i < 段)
  SELECT 字.t AS 字, (SELECT t FROM 中 ORDER BY i DESC LIMIT 1) AS 中, '(?:' || 字.t || '|[^(){}[\]"''`,]|[([{]' || (SELECT t FROM 中 ORDER BY i DESC LIMIT 1 OFFSET 1) || '[)\]}])+' AS 項, '(?:async\s*)?(?:\(\s*([\w$]*)\s*(?::[^()]*)?\)|([\w$]+))\s*=>\s*' AS 矢 FROM 字;
-- コメントを空白 1 つに換え、{ } のない後始末(.finally(hide)、.finally(() => hide())、両方の処理で同じことをして値と誤りをそのまま渡す .then)を、{ } のある .finally に書き換える
CREATE TABLE 括 AS WITH 元(s) AS (SELECT cb FROM 後候補 UNION SELECT ca FROM 後候補 UNION SELECT db FROM 後候補 UNION SELECT da FROM 後候補 UNION SELECT eb FROM 後候補 UNION SELECT ea FROM 後候補),
  一(s, t) AS MATERIALIZED (SELECT s, (SELECT group_concat(iif(key % 2, ifnull(value, ' '), value), '' ORDER BY key) FROM json_each(分ける(s, '(' || 字 || ')|\/\*[\s\S]*?\*\/|\/\/[^\n]*'))) FROM 元, 形),
  二(s, u, t) AS MATERIALIZED (SELECT s, t, (SELECT group_concat(iif(key % 2, '.finally(() => { ' || value || '(); })', value), '' ORDER BY key) FROM json_each(分ける(t, '\.finally\s*\(\s*((?!(?:null|undefined)\s*,?\s*\))[A-Za-z_$][\w$]*(?:\??\.[\w$]+)*)\s*,?\s*\)'))) FROM 一),
  -- 8 つごとに、間、全体、引数の名前(2 つ)、中、引数の名前(2 つ)、中
  三(s, u, g, 間, 全, r, 値中, e, 誤中) AS MATERIALIZED (SELECT s, u, key / 8, max(value) FILTER (WHERE key % 8 = 0), max(value) FILTER (WHERE key % 8 = 1), max(value) FILTER (WHERE key % 8 IN (2, 3)), max(value) FILTER (WHERE key % 8 = 4), max(value) FILTER (WHERE key % 8 IN (5, 6)), max(value) FILTER (WHERE key % 8 = 7)
    FROM 二, 形, json_each(分ける(t, '(\.then\s*\(\s*' || 矢 || '\{(' || 中 || ')\}\s*,\s*' || 矢 || '\{(' || 中 || ')\}\s*,?\s*\))')) GROUP BY s, u, key / 8),
  四(s, u, g, 間, 全, a, b) AS MATERIALIZED (SELECT s, u, g, 間, 全, 分ける(値中, '(?<![^;}\n])\s*return\s+' || 逃がす(r) || '\s*;?\s*$'), 分ける(誤中, '(?<![^;}\n])\s*throw\s+' || 逃がす(e) || '\s*;?\s*$') FROM 三),
  五(s, u, t) AS MATERIALIZED (SELECT s, u, group_concat(間 || CASE WHEN 全 IS NULL THEN '' WHEN json_array_length(a) = 2 AND json_array_length(b) = 2 AND NOT 空か(a ->> 0) AND NOT (a ->> 0) || char(10) || (b ->> 0) REGEXP '(?:\b(?:if|for|while)\s*\([^;{}]*\)|\belse)\s*(?:\n|$)'
      AND replace(replace(replace(a ->> 0, ' ', ''), char(10), ''), ';', '') = replace(replace(replace(b ->> 0, ' ', ''), char(10), ''), ';', '') THEN '.finally(() => { ' || 刈る(a ->> 0) || ' })' ELSE 全 END, '' ORDER BY g) FROM 四 GROUP BY s, u)
  SELECT s, u, (SELECT group_concat(CASE key % 4 WHEN 0 THEN value WHEN 3 THEN '.finally(() => { ' || value || '; })' ELSE '' END, '' ORDER BY key) FROM json_each(分ける(t, '\.finally\s*\(\s*' || 矢 || '(?!\{)(' || 項 || '?)\s*,?\s*\)'))) AS t FROM 五, 形;
CREATE UNIQUE INDEX 括のs ON 括(s);
DELETE FROM 数える文; INSERT INTO 数える文 SELECT t, '[{}]' FROM 括 UNION SELECT u, '[{}]' FROM 括;
CREATE TABLE 波形 AS WITH RECURSIVE 波(i, t) AS (SELECT 0, '[^{}]*' UNION ALL SELECT i + 1, '(?:[^{}]|\{' || t || '\})*' FROM 波 WHERE i < (SELECT ifnull(max(高), 0) FROM 高さ)) SELECT t AS 波 FROM 波 ORDER BY i DESC LIMIT 1;
-- 後始末ごとの、種類、Promise の形か、受け取る値の名前、中の文。9 つごとに、間、開きの語 7 つ、中
CREATE TABLE 塊(t, i, 種, 約, 引, 中, 文 TEXT);
CREATE TABLE 塊元(t TEXT PRIMARY KEY);
CREATE VIEW 塊を読む AS SELECT t, i, coalesce(a1, a5, a7) AS 種, a1 IS NOT NULL AS 約, 全部の語('^\s*([\w$]*)', coalesce(a2, a3, a4, a6, '')) ->> 0 AS 引, 中, (SELECT group_concat(replace(replace(x.value, ' ', ''), char(9), ''), ';' ORDER BY x.key) FROM json_each(分ける(中, '[;\n]')) x WHERE NOT 空か(x.value)) AS 文
  FROM (SELECT 塊元.t, p.key / 9 AS i, max(value) FILTER (WHERE key % 9 = 1) AS a1, max(value) FILTER (WHERE key % 9 = 2) AS a2, max(value) FILTER (WHERE key % 9 = 3) AS a3, max(value) FILTER (WHERE key % 9 = 4) AS a4, max(value) FILTER (WHERE key % 9 = 5) AS a5, max(value) FILTER (WHERE key % 9 = 6) AS a6, max(value) FILTER (WHERE key % 9 = 7) AS a7, max(value) FILTER (WHERE key % 9 = 8) AS 中
    FROM 塊元, 波形, json_each(分ける(塊元.t, '(?:\.(catch|finally)\s*\(\s*(?:async\s*)?(?:function\s*[\w$]*\s*\(([^()]*)\)|\(([^()]*)\)\s*=>|([\w$]+)\s*=>)\s*|(?<![\w$.])(?:(catch)\s*(?:\(([^()]*)\))?|(finally))\s*)\{(?=(' || 波 || '))')) p GROUP BY 塊元.t, p.key / 9) WHERE 中 IS NOT NULL;
INSERT INTO 塊元 SELECT t FROM 括 UNION SELECT u FROM 括;
INSERT INTO 塊 SELECT * FROM 塊を読む;
-- 前の文 b から後の文 a で新しく足した catch。前の catch のどれかが同じ中身で後の文にないか、前の文に { } のない .catch( があるときは、決められないので空
CREATE TABLE 新 AS WITH 組み(b, a) AS (SELECT x.t, y.t FROM 後候補 JOIN 括 x ON x.s = cb JOIN 括 y ON y.s = ca UNION SELECT x.t, y.t FROM 後候補 JOIN 括 x ON x.s = eb JOIN 括 y ON y.s = ea),
  前(b, 文, 数) AS (SELECT b, ifnull(文, ''), count(*) FROM (SELECT DISTINCT b FROM 組み) JOIN 塊 ON t = b AND 種 = 'catch' GROUP BY b, ifnull(文, ''))
  SELECT * FROM (SELECT b, a, i, 引, 中, row_number() OVER (PARTITION BY b, a, ifnull(文, '') ORDER BY i) - ifnull((SELECT 数 FROM 前 WHERE 前.b = 組み.b AND 前.文 = ifnull(塊.文, '')), 0) AS 余 FROM 組み JOIN 塊 ON t = a AND 種 = 'catch') n
  WHERE 余 > 0 AND NOT EXISTS (SELECT 1 FROM 前 WHERE 前.b = n.b AND 数 > (SELECT count(*) FROM 塊 WHERE t = n.a AND 種 = 'catch' AND ifnull(塊.文, '') = 前.文))
    AND json_array_length(分ける(n.b, '\.catch\s*\(')) - 1 <= (SELECT count(*) FROM 塊 WHERE t = n.b AND 種 = 'catch' AND 約);
-- 新しい catch の、最後の投げ直し(throw e)を除いた中身。条件つきの投げ直しは残す
CREATE TABLE 除いた AS SELECT b, a, row_number() OVER (PARTITION BY b, a ORDER BY i DESC) AS 番, 中, 分ける(中, '(?<![^;{}\n])\s*throw\s+' || 逃がす(引) || '\s*;?\s*$') ->> 0 AS 残 FROM 新 WHERE 引 <> '';
CREATE TABLE 外した AS WITH RECURSIVE r(b, a, 番, t) AS (SELECT DISTINCT b, a, 0, a FROM 除いた UNION ALL SELECT r.b, r.a, d.番, iif(d.残 REGEXP '(?:\b(?:if|for|while)\s*\([^;{}]*\)|\belse)\s*$', t, replace(t, '{' || d.中, '{' || d.残)) FROM r JOIN 除いた d ON d.b = r.b AND d.a = r.a AND d.番 = r.番 + 1)
  SELECT b, a, t, max(番) AS 番 FROM r GROUP BY b, a;
-- 比べる文の組。書いた組の新しい catch が誤りを伝えずに終わるときは、投げ直しの有無で動きが変わるので、投げ直しを残す
CREATE TABLE 比べ AS SELECT DISTINCT n, c, qc.t AS cb, iif(EXISTS (SELECT 1 FROM 新 WHERE b = qe.t AND a = re.t AND NOT ifnull((SELECT 刈る(x.value) FROM json_each(分ける(中, '[;\n]')) x WHERE NOT 空か(x.value) ORDER BY x.key DESC LIMIT 1), '') REGEXP '^throw\b'), rc.t, ifnull((SELECT t FROM 外した WHERE b = qc.t AND a = rc.t), rc.t)) AS kin,
    qd.t AS db, rd.t AS da, qe.t AS eb, re.t AS ea, rc.t REGEXP '\.(?:catch|finally)\s*\(' AS 約
  FROM 後候補 h JOIN 括 qc ON qc.s = h.cb JOIN 括 rc ON rc.s = h.ca JOIN 括 qd ON qd.s = h.db JOIN 括 rd ON rd.s = h.da JOIN 括 qe ON qe.s = h.eb JOIN 括 re ON re.s = h.ea
  -- 直す前から { } のない後始末があるときに、{ } 付きに広げる直しは、元の文の数でも見る
  WHERE ((SELECT count(*) FROM 塊 WHERE t = rc.t) > (SELECT count(*) FROM 塊 WHERE t = qc.t) OR (SELECT count(*) FROM 塊 WHERE t = rc.u) > (SELECT count(*) FROM 塊 WHERE t = qc.u))
    AND ((SELECT count(*) FROM 塊 WHERE t = rd.t) > (SELECT count(*) FROM 塊 WHERE t = qd.t) OR (SELECT count(*) FROM 塊 WHERE t = rd.u) > (SELECT count(*) FROM 塊 WHERE t = qd.u));
DELETE FROM 塊元; DELETE FROM 塊; INSERT INTO 塊元 SELECT kin FROM 比べ UNION SELECT ea FROM 比べ; INSERT INTO 塊 SELECT * FROM 塊を読む;
-- 後始末がすることは、呼び出しと代入の文で決まる。「if (x) reset();」は、条件を除いた文で比べる
CREATE TABLE 文片 AS SELECT t, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(replace(replace(x.value, '''', '"'), '`', '"'), '\s+'))) AS l FROM 塊, json_each(分ける(中, '[;\n{}]')) x;
CREATE TABLE 丸形 AS WITH RECURSIVE 丸(i, t) AS (SELECT 0, '[^()]*' UNION ALL SELECT i + 1, '(?:[^()]|\(' || t || '\))*' FROM 丸 WHERE i < (SELECT ifnull(max(length(l) - length(replace(l, '(', ''))), 0) FROM 文片)) SELECT t AS 丸 FROM 丸 ORDER BY i DESC LIMIT 1;
CREATE TABLE 動作 AS SELECT DISTINCT t, l FROM (SELECT t, json_extract(分ける(l, '^(?:(?:if|for|while|switch)\(' || 丸 || '\))+'), '$[#-1]') AS l FROM 丸形, 文片)
  WHERE NOT l REGEXP '^(?:if|for|while|switch)\(' AND l REGEXP '^[\w$.?]+\(.*\)$|^[\w$.?[\]"]+(?:[\-+*\/%]|\|\||&&|\?\?)?=(?![=>])';
-- Promise の形のときだけ、関数の矢印を除いて比べる
UPDATE 比べ SET cb = replace(cb, '=>', ' '), db = replace(db, '=>', ' '), da = replace(da, '=>', ' '), eb = replace(eb, '=>', ' ') WHERE 約;
ALTER TABLE 比べ ADD COLUMN kp; ALTER TABLE 比べ ADD COLUMN ep; UPDATE 比べ SET kp = iif(約, replace(kin, '=>', ' '), kin), ep = iif(約, replace(ea, '=>', ' '), ea);
INSERT OR IGNORE INTO 文 SELECT cb FROM 比べ UNION SELECT kp FROM 比べ UNION SELECT db FROM 比べ UNION SELECT da FROM 比べ UNION SELECT eb FROM 比べ UNION SELECT ep FROM 比べ;
INSERT INTO 指定 SELECT * FROM 指定を読む; INSERT OR IGNORE INTO 対 SELECT cb, kp FROM 比べ UNION SELECT db, da FROM 比べ UNION SELECT eb, ep FROM 比べ;
DELETE FROM 差; INSERT INTO 差 SELECT * FROM 差を数える;
-- もう片方だけが変える指定が、書いた組にあり、後始末の動作がすべて、書いた組の後始末にある
CREATE TABLE 後始末でよい AS SELECT DISTINCT n, c FROM 比べ h WHERE NOT EXISTS (SELECT 1 FROM 動作 WHERE t = kin AND l NOT IN (SELECT l FROM 動作 WHERE t = ea))
  AND NOT EXISTS (SELECT 1 FROM 差 w WHERE w.a = cb AND w.b = kp AND w.d <> 0 AND w.u NOT IN ('try', 'catch', 'finally') AND NOT (約 AND w.u IN ('.catch', '.finally', 'function')) AND w.u NOT IN (SELECT 引 FROM 塊 WHERE t = kin)
    AND sign(ifnull((SELECT d FROM 差 g WHERE g.a = db AND g.b = da AND g.u = w.u), 0)) <> sign(w.d) AND NOT iif(w.d > 0, EXISTS (SELECT 1 FROM 指定 WHERE s = ep AND u = w.u), ifnull((SELECT d FROM 差 g WHERE g.a = eb AND g.b = ep AND g.u = w.u), 0) < 0));
-- ■ 書き直し.sql
-- 先に: まとめ.sql/直しの組.sql
-- 先に: まとめ.sql/案.sql
-- 先に: まとめ.sql/当てた中身.sql
-- 先に: まとめ.sql/構文.sql
-- 先に: ../../../共通/scripts/決まり/まとめ.sql/上限の差.sql
-- 直しを当てた写しで、直しの組を書き直す箇所を、「まとめ直す: 」と「書き直す: 」の行で集める。入力: 前(直す前の文)、入れ子の数([{fi, 名, 入れ子: [class]}])
CREATE TABLE 行(行 TEXT);
-- 入力の上限は、指定された値か、定義の根拠を持つ値だけを書いてよい
CREATE TABLE 書く AS SELECT 組.*, 組.先 || ' の ' || (k + 1) || ' 件目(番号 ' || (SELECT group_concat(value, '、' ORDER BY key) FROM json_each(numbers)) AS 所, (length(after) - length(replace(after, '{値}', ''))) > (length(before) - length(replace(before, '{値}', ''))) AS 穴 FROM 組;
INSERT INTO 行 SELECT '書き直す: ' || 所 || ')が、値の決まっていない {値} を書く(直し方: 指定された値を書くか、直しの組から除く)' FROM 書く WHERE 穴;
CREATE TABLE 案の文 AS SELECT row_number() OVER () AS m, n, x, b, a FROM (
  SELECT n, x, before AS b, a.value AS a FROM 指摘, json_each(iif(json_type(x, '$.fix_after') = 'array', x -> 'fix_after', json_array(x ->> 'fix_after'))) a
  UNION ALL SELECT n, x, c.value ->> 'before', c.value ->> 'after' FROM 指摘, json_each(x, '$.other_changes') g, json_each(g.value) c);
INSERT INTO 上限の対 SELECT json_array('組', fi, k), ifnull(before, ''), ifnull(after, '') FROM 組 UNION ALL SELECT json_array('案', m), ifnull(b, ''), ifnull(a, '') FROM 案の文;
CREATE TABLE 組の上限 AS SELECT p ->> 1 AS fi, p ->> 2 AS k, name AS 名, value AS 値 FROM 増えた上限 WHERE p ->> 0 = '組';
CREATE TABLE 案の上限 AS SELECT n, x, name AS 名, value AS 値 FROM 増えた上限 JOIN 案の文 ON m = p ->> 1 WHERE p ->> 0 = '案';
INSERT OR IGNORE INTO 根拠の確かめ(e, v, project) SELECT e.value, 値, (SELECT j ->> 'project' FROM 案) FROM 案の上限, json_each(ifnull(x -> 'limit_basis', '[]')) e;
CREATE TABLE 根拠 AS SELECT DISTINCT n, 名, 値 FROM 案の上限 WHERE 値 = CAST(x ->> 'user_value' AS TEXT) OR EXISTS (SELECT 1 FROM json_each(ifnull(x -> 'limit_basis', '[]')) e JOIN 根拠の確かめ c ON c.e = e.value AND c.v = 値 AND c.理由 IS NULL);
INSERT INTO 行 SELECT '書き直す: ' || 所 || ')が、根拠のある値でも指定された値でもない ' || 名 || ' ' || 値 || ' を書く(直し方: 選んだ指摘の案にある値だけを書き、ほかの上限は直しの組から除く。上限を追加することが目的で値がない番号は、unresolved に理由「入力の上限の値は人が決める」で入れる)'
  FROM 書く JOIN 組の上限 USING (fi, k) WHERE NOT 穴 AND NOT EXISTS (SELECT 1 FROM 組の番号 b JOIN 根拠 r USING (n) WHERE b.fi = 書く.fi AND b.k = 書く.k AND r.名 = 組の上限.名 AND r.値 = 組の上限.値);
-- まとめた組の前の文が、組の行の範囲にある指摘の直す前の文を含むかと、後の文が同じイベントの処理を 2 か所以上に増やさないか
CREATE TABLE まとめ AS SELECT 書く.*, iif(a.value ->> 'status' = '書く', a.value ->> 'line', 0) AS 始, (a.value ->> 'line') + length(before) - length(replace(before, char(10), '')) AS 終 FROM 書く LEFT JOIN 当て USING (fi) LEFT JOIN json_each(出, '$.edits') a ON a.key = 書く.k WHERE json_array_length(numbers) > 1;
INSERT INTO 行 SELECT 'まとめ直す: ' || 所 || '、' || 始 || '〜' || 終 || ' 行目)の前の文が、指摘 ' || b.key || ' の直す前の文「' || substr(そろえ(b.value ->> 'before'), 1, 60) || '」を含まない(直し方: 前の文を、指摘 ' || b.key || ' の直す前の文を含む範囲に広げ、後の文にその指摘の直しを入れる)'
  FROM まとめ, json_each((SELECT j FROM 入 WHERE 名 = '前')) b WHERE kind <> 'insert' AND CAST(b.key AS INTEGER) IN (SELECT value FROM json_each(numbers)) AND instr(そろえ(before), そろえ(b.value ->> 'before')) = 0 AND 始 > 0
    AND b.value ->> 'line' BETWEEN 1 AND 終 AND (b.value ->> 'line') + length(b.value ->> 'before') - length(replace(b.value ->> 'before', char(10), '')) >= 始;
CREATE VIEW 処理(s, h, 数) AS SELECT s, (SELECT group_concat(value, ' ' ORDER BY key) FROM json_each(分ける(h.value, '\s+'))) AS h, count(*) FROM (SELECT before AS s FROM まとめ UNION SELECT after FROM まとめ), json_each(全部の語('\bon[A-Za-z]+\s*=\s*(?:"[^"]*"|''[^'']*''|\{[^{}]*\})', s)) h GROUP BY 1, 2;
INSERT INTO 行 SELECT 'まとめ直す: ' || 所 || '、' || iif(始 > 0, 始 || '〜' || 終 || ' 行目', '行は決まらない') || ')の後の文が、同じイベントの処理 ' || h || ' を ' || 数 || ' か所に持つ(直し方: そのイベントの処理を 1 か所だけに書く)' FROM まとめ JOIN 処理 p ON p.s = after WHERE 数 > 1 AND 数 > ifnull((SELECT 数 FROM 処理 q WHERE q.s = before AND q.h = p.h), 0);
CREATE VIEW 当てると(fi, 頭) AS SELECT fi, '書き直す: ' || 先 || ' の直しを当てると、' || file FROM 中;
INSERT INTO 行 SELECT 頭 || ' を JavaScript の構文として読めなくなる(直し方: 直しの組の前の文と後の文を、当てたあとの文がつながる形に書き直す)' FROM 当てると JOIN 中 USING (fi) WHERE 拡 IN ('.js', '.cjs', '.mjs') AND fi IN (SELECT fi FROM 壊れた)
  UNION ALL SELECT 頭 || ' で、' || 名 || ' の宣言が、' || 名 || ' を使う行に届かなくなる(直し方: ' || 名 || ' を try などのブロックの前で宣言し、ブロックの中では代入だけをする。使う行のすべてを、宣言と同じブロックに入れてもよい)' FROM 当てると JOIN 届かない USING (fi)
  UNION ALL SELECT 頭 || ' で、同じ呼び出し ' || substr(そろえ(文), 1, 60) || ' が try か catch の中と finally の両方にあり、2 回実行される(直し方: finally の 1 か所だけに残し、try と catch の中の同じ呼び出しを消す)' FROM 当てると JOIN 重なる呼び出し USING (fi)
  UNION ALL SELECT 頭 || ' で、2 件以上の指摘の直しにより、同じ class の囲み ' || (x.value ->> '名') || ' が入れ子になる(直し方: 重さが「直す」の指摘、同じ重さなら番号の小さい指摘の囲みだけを書き、ほかの番号をその直しの組の numbers に追加して、ほかの指摘の囲みを追加する変更は書かない)'
    FROM 当てると, ファイル, json_each(中身) x WHERE 名前 = '入れ子の数' AND x.value ->> 'fi' = fi AND x.value ->> '名' IN (SELECT value FROM json_each(x.value, '$.入れ子'));
-- 開きと閉じの数の差。タグは、コメントと、script と style の中を除いて、名前ごとに数える(中身のない要素と自分で閉じる要素は数えない)。括弧は、コメントと文字列の中を除いて数える
CREATE TABLE 側 AS SELECT fi, タグ, 0 AS 後か, ifnull((SELECT t FROM 空にした WHERE s = 前 AND 型), 前) AS s, 拡 FROM 中 JOIN 見る種類 USING (fi) UNION ALL SELECT fi, タグ, 1, ifnull((SELECT t FROM 空にした WHERE s = 後 AND 型), 後), 拡 FROM 中 JOIN 見る種類 USING (fi);
CREATE TABLE タグの字句 AS WITH タグ文(fi, 後か, s) AS MATERIALIZED (SELECT fi, 後か, (SELECT group_concat(iif(key % 3 = 2, '', value), '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '<!--[\s\S]*?-->'))), '(<([sS][cC][rR][iI][pP][tT]|[sS][tT][yY][lL][eE])\b[^>]*>)[\s\S]*?(?=<\/\2>)'))) FROM 側 WHERE タグ),
  片 AS (SELECT fi, 後か, p.key AS i, p.value AS v, lag(p.value) OVER (PARTITION BY fi, 後か ORDER BY p.key) AS 前 FROM タグ文, json_each(分ける(s, '(<\/?[A-Za-z][\w.:-]*|["''{}>])')) p)
  SELECT fi, 後か, row_number() OVER (PARTITION BY fi, 後か ORDER BY i) AS i, v, 前 GLOB '*/' AS 閉 FROM 片 WHERE i % 2 UNION ALL SELECT fi, 後か, (max(i) + 2) / 2, '', max(v) FILTER (WHERE i = 末) GLOB '*/' FROM (SELECT *, max(i) OVER (PARTITION BY fi, 後か) AS 末 FROM 片) GROUP BY fi, 後か;
CREATE UNIQUE INDEX タグの字句のi ON タグの字句(fi, 後か, i);
-- 開くタグの終わりの「>」を、引用符の中と { } の中を飛ばして、深さで数えて探す。名 は、いま中にいる開くタグ。閉じる「>」がないまま文の終わり(空の字)に着いたタグも、開くタグに数える
CREATE TABLE タグ印 AS WITH RECURSIVE r(fi, 後か, i, 名, 引, 深, 出, d) AS (SELECT DISTINCT fi, 後か, 0, NULL, NULL, 0, NULL, 0 FROM タグの字句
  UNION ALL SELECT r.fi, r.後か, t.i, CASE WHEN 名 IS NULL THEN iif(v GLOB '<[A-Za-z]*', substr(v, 2), NULL) WHEN 引 IS NULL AND v = '>' AND 深 <= 0 THEN NULL ELSE 名 END,
    CASE WHEN 名 IS NULL OR v = 引 THEN NULL WHEN 引 IS NULL AND v IN ('"', '''') THEN v ELSE 引 END, CASE WHEN 名 IS NULL THEN 0 WHEN 引 IS NULL AND v = '{' THEN 深 + 1 WHEN 引 IS NULL AND v = '}' THEN 深 - 1 ELSE 深 END,
    CASE WHEN 名 IS NULL THEN iif(v GLOB '</*', substr(v, 3), NULL) WHEN (v = '' OR (引 IS NULL AND v = '>' AND 深 <= 0)) AND NOT ifnull(閉, 0) THEN 名 END, iif(名 IS NULL, -1, 1)
  FROM r JOIN タグの字句 t ON t.fi = r.fi AND t.後か = r.後か AND t.i = r.i + 1) SELECT fi, 後か, 出 AS 名, d FROM r WHERE 出 IS NOT NULL;
CREATE TABLE 数え AS WITH 印(fi, 後か, 名, d) AS (SELECT * FROM タグ印
    UNION ALL SELECT fi, 後か, CASE WHEN t.value IN ('{', '}') THEN '{}' WHEN t.value IN ('(', ')') THEN '()' ELSE '[]' END, iif(t.value IN ('{', '(', '['), 1, -1) FROM 側, json_each(全部の語('\/\*[\s\S]*?(?:\*\/|$)|' || iif(拡 IN (SELECT 拡 FROM 種類 WHERE 種 = 'スタイル'), '', '\/\/[^\n]*|') || '"(?:[^"\\\n]|\\[\s\S])*"?|''(?:[^''\\\n]|\\[\s\S])*''?|`(?:[^`\\]|\\[\s\S])*`?|[{}()[\]]', s)) t WHERE NOT タグ AND t.value IN ('{', '}', '(', ')', '[', ']'))
  SELECT fi, 名, total(d) FILTER (WHERE NOT 後か) AS 前, total(d) FILTER (WHERE 後か) AS 後 FROM 印 WHERE lower(名) NOT IN ('area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr') OR d < 0 GROUP BY fi, 名;
INSERT INTO 行 SELECT 頭 || iif(名 IN ('{}', '()', '[]'), ' の括弧', ' のタグ') || 'の開きと閉じのつり合いが変わる: ' || 名 || '(前 ' || CAST(前 AS INTEGER) || '、後 ' || CAST(後 AS INTEGER) || ')' FROM 数え JOIN 当てると USING (fi) WHERE 前 <> 後;
-- JavaScript と TypeScript のファイルで、直しの後の文に出て直す前のファイルにない名前のうち、書くだけで一度も読まない名前
CREATE TABLE 本文 AS SELECT fi, 前, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(後, '\/\*[\s\S]*?\*\/'))), '(?<!:)\/\/[^\n]*'))) AS s FROM 中 WHERE 拡 REGEXP '^\.[cm]?[jt]sx?$';
CREATE TABLE 新しい名前 AS SELECT DISTINCT fi, m.value AS 名, '(?<![\w$.])' || 逃がす(m.value) || '(?![\w$])' AS 形 FROM (SELECT fi, 本文.前, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける((SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(after, '\/\*[\s\S]*?\*\/'))), '(?<!:)\/\/[^\n]*'))) AS t FROM 本文 JOIN 組 USING (fi)),
    json_each(全部の語('(?<![\w$.])[A-Za-z_$][\w$]*(?![\w$])(?!\s*:)', (SELECT group_concat(value, '""' ORDER BY key) FROM json_each(分ける(t, '''(?:[^''\\\n]|\\.)*''|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`'))))) m
  WHERE instr(' break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static async await of undefined NaN Infinity interface type implements package private protected public as from get set ', ' ' || m.value || ' ') = 0;
DELETE FROM 新しい名前 WHERE EXISTS (SELECT 1 FROM 本文 WHERE 本文.fi = 新しい名前.fi AND 前 REGEXP 形);
-- 宣言するだけの所と、代入の左は、値を書くだけなので、読む所に数えない。export した宣言は、ほかのファイルが読むので、読む所に数える
DELETE FROM 新しい名前 WHERE EXISTS (SELECT 1 FROM 本文 WHERE 本文.fi = 新しい名前.fi AND s REGEXP '(?<!(?:const|let|var)\s+)' || 形 || '(?!\s*(?:=(?![=>])|(?:\+|-|\*|\/|%|\|\||&&|\?\?)=))|(?<=export\s+(?:const|let|var)\s+)' || 形);
-- 文字列の中の語と、開いたままのタグの中の属性の名前(<input autoFocus={true}> の autoFocus)は、コードの名前に数えない。構文として読めるファイルは、構文の名前で決める
-- 名前の所(読)ごとに、直前の 4,000 字にある近い 20 個のタグの始まりから名前までの文を、引用符と { } の中の正規表現を飛ばし、{ } の深さを数えて読む。{ } の外の「>」に会わずに名前に着くタグがあれば、属性とする
CREATE TABLE 出る所 AS SELECT n.fi, n.名, p.key AS 読, (SELECT group_concat(value, '' ORDER BY key) FROM json_each(分ける(s, '(' || n.形 || ')')) q WHERE q.key < p.key) AS 前 FROM 新しい名前 n JOIN 本文 USING (fi), json_each(分ける(s, '(' || n.形 || ')')) p WHERE p.key % 2 AND NOT EXISTS (SELECT 1 FROM 木 WHERE 木.fi = n.fi AND 側 = '後' AND 木 <> 'null');
CREATE TABLE 印の文 AS WITH 片 AS (SELECT fi, 名, 読, p.key AS k, p.value AS v, max(p.key) OVER (PARTITION BY fi, 名, 読) AS 末 FROM 出る所, json_each(分ける(substr(前, -4000), '(<[A-Za-z][\w.:-]*(?=\s))')) p WHERE NOT 前 REGEXP '(?:\b(?:let|const|var)|[;{(])\s*$')
  SELECT row_number() OVER () AS 目, fi, 名, 読, (SELECT group_concat(v, '' ORDER BY k) FROM 片 q WHERE q.fi = 片.fi AND q.名 = 片.名 AND q.読 = 片.読 AND q.k > 片.k) AS 文 FROM 片 WHERE k % 2 AND k > 末 - 41;
-- 終 は、その字から始まる引用か正規表現の終わりの位置(ほかの字は、その字の位置。閉じる引用符がないときは空)
CREATE TABLE 字句 AS SELECT 目, 所, v, CASE WHEN v IN ('"', '''', '`') THEN 所 + nullif(instr(substr(文, 所 + 1), v), 0)
    WHEN v = '/' AND substr(文, max(1, 所 - 20), min(20, 所 - 1)) REGEXP '(?:^|=>|[(,=:[!&|?{;]|\breturn)\s*$' THEN 所 - 1 + ifnull(length(全部の語('^\/(?![\/*])(?:[^\/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/', substr(文, 所)) ->> 0), 1) ELSE 所 END AS 終, v = '>' AND substr(文, 所 - 1, 1) IS NOT '=' AS 閉
  FROM (SELECT 目, 文, p.key AS k, p.value AS v, sum(length(p.value)) OVER (PARTITION BY 目 ORDER BY p.key) AS 所 FROM 印の文, json_each(分ける(文, '(["''`\/{}()>])')) p) WHERE k % 2;
CREATE UNIQUE INDEX 字句の所 ON 字句(目, 所);
CREATE TABLE 属性の所 AS WITH RECURSIVE r(目, p, 波, 丸) AS (SELECT 目, 0, 0, 0 FROM 印の文
  UNION ALL SELECT r.目, iif(v = '/' AND 波 <= 0, 所, 終), 波 + (v = '{') - (v = '}'), 丸 + iif(波 = 0, (v = '(') - (v = ')'), 0) FROM r JOIN 字句 t ON t.目 = r.目 AND t.所 = (SELECT min(所) FROM 字句 u WHERE u.目 = r.目 AND u.所 > p) WHERE 終 IS NOT NULL AND NOT (閉 AND 波 = 0))
  SELECT DISTINCT fi, 名, 読 FROM r JOIN 印の文 USING (目) WHERE 波 = 0 AND 丸 = 0 AND NOT EXISTS (SELECT 1 FROM 字句 u WHERE u.目 = r.目 AND u.所 > p);
INSERT INTO 行 SELECT 頭 || ' で、直しが新しく持ち込んだ名前 ' || 名 || ' を書く(代入する)だけで、一度も読まない(直し方: 同じ属性や値を、別の直しと同じ名前で書く。名前を宣言して使う)' FROM 新しい名前 n JOIN 本文 USING (fi) JOIN 当てると USING (fi)
  WHERE CASE WHEN EXISTS (SELECT 1 FROM 木 WHERE 木.fi = n.fi AND 側 = '後' AND 木 <> 'null') THEN 名 IN (SELECT 名 FROM コードの名前 c WHERE c.fi = n.fi)
    ELSE EXISTS (SELECT 1 FROM 出る所 x WHERE x.fi = n.fi AND x.名 = n.名 AND (x.fi, x.名, x.読) NOT IN (SELECT fi, 名, 読 FROM 属性の所)) END;
CREATE VIEW 問題 AS SELECT '直しの組' AS 場所, 行 AS 理由, '行の直し方のとおりに直す' AS 直し方, 5 AS 終了 FROM 行;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止め', json_object('終了', 5, '理由', '直しの組を書き直す箇所がある(' || count(*) || ' 件)。', '次', '標準エラーの「まとめ直す: 」と「書き直す: 」の行が指す直しの組を書き直し、apply-fixes.js と、決まり/e2eを動かす.json の行 check-fix-plan をもう一度実行する。') FROM 行 HAVING count(*) > 0;
-- ■ 材料.sql
-- 先に: まとめ.sql/直しの組.sql
-- 先に: まとめ.sql/案.sql
-- 囲みの差を数える対と、直しを当てる画面のファイルを出す
CREATE VIEW 問題 AS SELECT NULL AS 場所, NULL AS 理由, NULL AS 直し方, 0 AS 終了 WHERE 0;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '囲み', json_group_array(json_object('b', before, 'a', after)) FROM (SELECT before, after FROM 変更 UNION SELECT before, after FROM 組 WHERE json_array_length(numbers) > 1)
  -- 直しを当てる画面のファイルと、写しの名前(拡張子は、apply-fixes.js が見るので残す)
  UNION ALL SELECT '写し', json_group_array(json_object('fi', fi, 'path', path, '先', 先, '名', fi || ifnull(全部の語('[^\/](\.[^.\/]*)$', path) ->> 0, '')) ORDER BY fi) FROM 頁 WHERE 全文(path) IS NOT NULL AND fi IN (SELECT fi FROM 組);
-- ■ 案.sql
-- 直しの案、選んだ指摘、選んだ指摘の中身を表にする。入力: 案、選、中身、組
CREATE TABLE 要る入力(名前 TEXT); INSERT INTO 要る入力 VALUES ('案'), ('選'), ('中身'), ('組');
CREATE TABLE 入 AS SELECT 名前 AS 名, replace(replace(replace(replace(中身, '\\', char(57344)), '\r\n', '\n'), '\r"', '"'), char(57344), '\\') AS j FROM ファイル;
CREATE VIEW 案(j) AS SELECT j FROM 入 WHERE 名 = '案';
CREATE VIEW 選(j) AS SELECT j FROM 入 WHERE 名 = '選';
CREATE TABLE 直す AS SELECT DISTINCT n.value AS n FROM 選, json_each(j, '$.fix') n;
CREATE TABLE 未決 AS SELECT DISTINCT u.value ->> 'number' AS n FROM 案, json_each(j, '$.unresolved') u;
CREATE TABLE 頁 AS SELECT f.key AS fi, f.value ->> 'path' AS path, f.value ->> 'file' AS file, f.value ->> 'edits' AS 先, f.value -> 'fixes' AS fixes FROM 案, json_each(j, '$.files') f;
CREATE TABLE 直 AS SELECT fi, x.key AS i, x.value ->> 'number' AS n FROM 頁, json_each(fixes) x;
-- 指摘ごとの、選んだ案の後の文
CREATE TABLE 指摘 AS SELECT x.value ->> 'number' AS n, x.value AS x, x.value ->> 'kind' AS kind, x.value ->> 'rule_id' AS 規則, iif(x.value ->> 'weight' = '直す', 0, 1) AS 重さ, ifnull(x.value ->> 'fix_before', '') AS before,
    ifnull(iif(json_type(x.value, '$.fix_after') = 'array', x.value ->> ('$.fix_after[' || (ifnull(選.j ->> ('$.plans.' || json_quote((x.value ->> '$.number') || '')), 1) - 1) || ']'), x.value ->> 'fix_after'), '') AS after
  FROM 入, 選, json_each(入.j) x WHERE 名 = '中身' GROUP BY x.value ->> 'number' HAVING min(x.key) >= 0;
-- 選んだ案の変更のすべて(c = 0 は 1 件目の直し、1 からは 2 件目からの変更)
CREATE TABLE 変更 AS SELECT n, 0 AS c, x ->> 'file' AS file, before, ifnull(x ->> 'occurrence', 1) AS occ, after FROM 指摘 WHERE kind <> 'insert'
  UNION ALL SELECT CAST(m.key AS INTEGER), c.key + 1, c.value ->> 'file', c.value ->> 'before', ifnull(c.value ->> 'occurrence', 1), c.value ->> 'after' FROM 選, json_each(j, '$.changes') m, json_each(m.value) c;
-- 変更のファイルと、直しの案のファイル
CREATE TABLE 同じ AS SELECT file, min(fi) AS fi FROM (SELECT v.file, 頁.fi FROM (SELECT file FROM 変更 UNION SELECT x ->> 'file' FROM 指摘) v, 案, 頁 WHERE 頁.file = v.file OR つなぐ(案.j ->> 'project', v.file) = 頁.path) GROUP BY file;
-- 査読のあとに中身を変えた番号。番号を持つ直しの組の、ファイルと中身の並びを、1 回目の査読の前の並びと比べる
CREATE TABLE 書直 AS WITH 初(n, 値) AS (SELECT n.value, group_concat((f.value ->> 'path') || ' ' || (e.value ->> '中身'), ' ' ORDER BY f.value ->> 'path', e.value ->> '中身') FROM 入, json_each(j, '$.files') f, json_each(f.value, '$.edits') e, json_each(e.value, '$.numbers') n WHERE 名 = '最初' GROUP BY n.value),
  今(n, 値) AS (SELECT n, group_concat(path || ' ' || 中身, ' ' ORDER BY path, 中身) FROM 組 JOIN 組の番号 USING (fi, k) GROUP BY n)
  SELECT 直す.n FROM 直す LEFT JOIN 初 USING (n) LEFT JOIN 今 USING (n) WHERE 初.値 IS NOT 今.値 AND EXISTS (SELECT 1 FROM 入 WHERE 名 = '最初' AND json_type(j) = 'object');
-- ■ 構文.sql
-- 直す前と直したあとの構文の比べ。入力: 構文([{fi, 側: 前か後, 木: 確かめる.mjs の readCode の返り値か null}])
-- 表 壊れた(fi): 直す前は読めて、直したあとは構文として読めない。表 届かない(fi, 名): 直しで宣言が参照に届かなくなった名前。表 重なる呼び出し(fi, 文): 直しで try か catch の中と finally の両方に置かれた同じ呼び出し。表 コードの名前(fi, 名): 直したあとのコードに出る名前
CREATE TABLE 木 AS SELECT x.value ->> 'fi' AS fi, x.value ->> '側' AS 側, x.value -> '木' AS 木 FROM ファイル, json_each(中身) x WHERE 名前 = '構文';
CREATE TABLE 壊れた AS SELECT a.fi FROM 木 a JOIN 木 b USING (fi) WHERE a.側 = '前' AND a.木 <> 'null' AND b.側 = '後' AND b.木 = 'null';
CREATE TABLE 範囲木 AS SELECT fi, 側, x.value ->> 'i' AS i, x.value ->> '上' AS 上, x.value ->> '関数' AS 関数, x.value ->> '種' AS 種, x.value ->> '厳' AS 厳 FROM 木, json_each(木, '$.範囲') x;
CREATE TABLE 宣言 AS SELECT fi, 側, x.value ->> '範囲' AS 範囲, x.value ->> '名' AS 名, x.value ->> 'j' AS j, x.value ->> '位置' AS 位置, x.value ->> '行' AS 行, x.value ->> '上がる' AS 上がる FROM 木, json_each(木, '$.宣言') x;
CREATE INDEX 宣言の名 ON 宣言(fi, 側, 名, 範囲);
-- strict でないスクリプトの、ブロックの中の関数の宣言は、囲む関数の範囲からも呼べる
INSERT INTO 宣言 SELECT d.fi, d.側, r.関数, d.名, 0, d.位置, d.行, 0 FROM 宣言 d JOIN 範囲木 r ON r.fi = d.fi AND r.側 = d.側 AND r.i = d.範囲 WHERE 上がる AND NOT 厳 AND r.関数 <> r.i AND NOT EXISTS (SELECT 1 FROM 宣言 o WHERE o.fi = d.fi AND o.側 = d.側 AND o.範囲 = r.関数 AND o.名 = d.名) GROUP BY d.fi, d.側, r.関数, d.名;
-- 範囲 s から外側へたどった範囲 a と、その遠さ
CREATE TABLE 外側 AS WITH RECURSIVE u(fi, 側, s, a, 遠) AS (SELECT fi, 側, i, i, 0 FROM 範囲木 UNION ALL SELECT u.fi, u.側, s, r.上, 遠 + 1 FROM u JOIN 範囲木 r ON r.fi = u.fi AND r.側 = u.側 AND r.i = a WHERE r.上 >= 0) SELECT * FROM u;
CREATE INDEX 外側のs ON 外側(fi, 側, s);
CREATE TABLE 参照 AS SELECT fi, 側, x.key AS i, x.value ->> '範囲' AS 範囲, x.value ->> '名' AS 名, x.value ->> '行' AS 行 FROM 木, json_each(木, '$.参照') x;
CREATE TABLE 行の数 AS SELECT fi, 名, 行, count(DISTINCT 位置) FILTER (WHERE 側 = '前') AS 前, count(DISTINCT 位置) FILTER (WHERE 側 = '後') AS 後 FROM 宣言 GROUP BY fi, 名, 行;
-- 参照の当たり方。宣言の行が、直す前と直したあとに 1 つずつだけあるときは、その行を同じ宣言とみなす。ほかは、当たる宣言の外側にある同じ名前の宣言の数(深さ)で比べる
CREATE TABLE 当たり AS SELECT p.fi, p.側, p.i, p.行, p.名, CASE WHEN d.行 IS NULL THEN 'なし' WHEN n.前 = 1 AND n.後 = 1 THEN '行 ' || d.行 ELSE '深さ ' || (d.数 - 1) END AS 態, p.範囲
  FROM 参照 p LEFT JOIN (SELECT p.fi, p.側, p.i, c.行, count(DISTINCT c.位置) AS 数, min(u.遠) FROM 参照 p JOIN 外側 u ON u.fi = p.fi AND u.側 = p.側 AND u.s = p.範囲 JOIN 宣言 c ON c.fi = p.fi AND c.側 = p.側 AND c.名 = p.名 AND c.範囲 = u.a AND c.j = 0 GROUP BY p.fi, p.側, p.i) d USING (fi, 側, i) LEFT JOIN 行の数 n ON n.fi = p.fi AND n.名 = p.名 AND n.行 = d.行;
CREATE TABLE 態 AS SELECT fi, 行, 名, 態, count(*) FILTER (WHERE 側 = '前') AS 前, count(*) FILTER (WHERE 側 = '後') AS 後 FROM 当たり WHERE fi IN (SELECT fi FROM 木 GROUP BY fi HAVING count(木) FILTER (WHERE 木 <> 'null') = 2) GROUP BY fi, 行, 名, 態;
CREATE TABLE 届かない AS SELECT DISTINCT fi, 名 FROM (SELECT fi, 行, 名 FROM 態 GROUP BY fi, 行, 名
  -- 前からある行の参照は、前の当たり方が減り、今の当たり方が増えたとき
  HAVING (sum(前) > 0 AND sum(後) > 0 AND max(態 <> 'なし' AND 後 < 前) AND max(後 > 前))
    -- 新しい行(同じ文を増やした分を含む)の参照は、どの宣言にも当たらず、囲む関数の中(その中の関数も含む)に同じ名前の宣言があるとき。関数の外の参照は、関数の外の宣言だけを見る
    OR (sum(後) > sum(前) AND max(態 = 'なし' AND 後 > 前) AND EXISTS (SELECT 1 FROM 当たり p JOIN 外側 u ON u.fi = p.fi AND u.側 = p.側 AND u.s = p.範囲 JOIN 範囲木 v ON v.fi = p.fi AND v.側 = p.側 AND v.i = u.a AND v.関数 = v.i JOIN 宣言 d ON d.fi = p.fi AND d.側 = p.側 AND d.名 = p.名
      WHERE p.fi = 態.fi AND p.側 = '後' AND p.行 = 態.行 AND p.名 = 態.名 AND p.態 = 'なし' AND iif(v.種 IN ('global', 'module'), (SELECT 関数 FROM 範囲木 s WHERE s.fi = p.fi AND s.側 = p.側 AND s.i = d.範囲) = v.i, v.i IN (SELECT a FROM 外側 w WHERE w.fi = p.fi AND w.側 = p.側 AND w.s = d.範囲)))));
CREATE TABLE 節 AS SELECT fi, 側, x.value ->> 'i' AS i, x.value ->> '親' AS 親, x.value ->> '欄' AS 欄, x.value ->> '種' AS 種, x.value ->> '名' AS 名, x.value ->> '式' AS 式, x.value ->> '略' AS 略, x.value ->> '形' AS 形, x.value ->> '文' AS 文 FROM 木, json_each(木, '$.節') x;
CREATE INDEX 節のi ON 節(fi, 側, i); CREATE INDEX 節の親 ON 節(fi, 側, 親);
-- 呼び出しの文 i の、await を除いた呼び出しの形
CREATE TABLE 呼 AS WITH RECURSIVE r(fi, 側, i, 今) AS (SELECT fi, 側, i, i FROM 節 WHERE 種 = 'ExpressionStatement' UNION ALL SELECT r.fi, r.側, r.i, c.i FROM r JOIN 節 p ON p.fi = r.fi AND p.側 = r.側 AND p.i = 今 AND p.種 IN ('ExpressionStatement', 'AwaitExpression') JOIN 節 c ON c.fi = r.fi AND c.側 = r.側 AND c.親 = p.i AND c.欄 IN ('expression', 'argument'))
  SELECT r.fi, r.側, r.i, n.形 FROM r JOIN 節 n ON n.fi = r.fi AND n.側 = r.側 AND n.i = 今 WHERE n.種 = 'CallExpression' OR (n.種 = 'ChainExpression' AND EXISTS (SELECT 1 FROM 節 c WHERE c.fi = r.fi AND c.側 = r.側 AND c.親 = n.i AND c.種 = 'CallExpression'));
CREATE UNIQUE INDEX 呼のi ON 呼(fi, 側, i);
-- finally を持つ try ごとの、try と catch の中で実行される節。定義するだけの関数の中は見ず、その場で呼ぶ関数の中は見る
CREATE TABLE 重なり AS WITH RECURSIVE 試(fi, 側, t, 終) AS (SELECT fi, 側, 親, i FROM 節 WHERE 欄 = 'finalizer'), 中(fi, 側, t, i) AS (SELECT s.fi, s.側, t, n.i FROM 試 s JOIN 節 n ON n.fi = s.fi AND n.側 = s.側 AND n.親 = t AND n.欄 IN ('block', 'handler')
    UNION SELECT m.fi, m.側, t, c.i FROM 中 m JOIN 節 c ON c.fi = m.fi AND c.側 = m.側 AND c.親 = m.i JOIN 節 p ON p.fi = m.fi AND p.側 = m.側 AND p.i = m.i WHERE c.種 <> 'ClassBody' AND (c.種 NOT IN ('FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression') OR (c.欄 = 'callee' AND p.種 = 'CallExpression')))
  SELECT s.fi, s.側, n.i, n.文, k.形, row_number() OVER (PARTITION BY s.fi, s.側, k.形 ORDER BY n.i) AS 番 FROM 試 s JOIN 節 n ON n.fi = s.fi AND n.側 = s.側 AND n.親 = 終 JOIN 呼 k ON k.fi = n.fi AND k.側 = n.側 AND k.i = n.i
  WHERE k.形 IN (SELECT q.形 FROM 中 m JOIN 呼 q ON q.fi = m.fi AND q.側 = m.側 AND q.i = m.i WHERE m.fi = s.fi AND m.側 = s.側 AND m.t = s.t);
CREATE TABLE 重なる呼び出し AS SELECT fi, 文 FROM 重なり a WHERE 側 = '後' AND EXISTS (SELECT 1 FROM 木 WHERE 木.fi = a.fi AND 木.側 = '前' AND 木 <> 'null') AND NOT EXISTS (SELECT 1 FROM 重なり b WHERE b.fi = a.fi AND b.側 = '前' AND b.形 = a.形 AND b.番 = a.番);
CREATE TABLE コードの名前 AS SELECT DISTINCT n.fi, n.名 FROM 節 n LEFT JOIN 節 p ON p.fi = n.fi AND p.側 = n.側 AND p.i = n.親 WHERE n.側 = '後' AND n.種 IN ('Identifier', 'PrivateIdentifier')
  AND NOT ifnull((p.種 = 'MemberExpression' AND n.欄 = 'property' AND NOT p.式) OR (p.種 = 'Property' AND n.欄 = 'key' AND NOT p.式 AND NOT p.略) OR (p.種 = 'LabeledStatement' AND n.欄 = 'label'), 0);
-- ■ 残った箇所.sql
-- 先に: まとめ.sql/直しの組.sql
-- 先に: まとめ.sql/案.sql
-- 指摘の行の範囲の中に直す前の文があるのに直さない行を、書き換える前の中身で見つける。入力: 当て([{fi, 終了, 出力, 前, 後}])
CREATE TABLE 当て AS SELECT x.value ->> 'fi' AS fi, x.value ->> '終了' AS 終了, 読み解く(x.value ->> '出力') AS 出, x.value ->> '前' AS 前 FROM 入, json_each((SELECT 中身 FROM ファイル WHERE 名前 = '当て')) x WHERE 名 = '案';
CREATE TABLE 範囲 AS SELECT DISTINCT 直.fi, 直.n, p.value ->> 'line' AS a, p.value ->> 'line_end' AS z, (SELECT 刈る(group_concat(刈る(value), char(10) ORDER BY key)) FROM json_each(分ける(p.value ->> 'before', '\n'))) AS 前 FROM 選, json_each(j, '$.places') p JOIN 直 ON 直.n = CAST(p.key AS INTEGER);
CREATE TABLE 行 AS SELECT fi, x.key + 1 AS i, 刈る(x.value) AS l FROM 当て, json_each(分ける(前, '\r?\n')) x WHERE fi IN (SELECT fi FROM 範囲);
CREATE UNIQUE INDEX 行のi ON 行(fi, i);
CREATE TABLE 直した AS SELECT 当て.fi, x.value ->> 'line' AS a, (x.value ->> 'line') + json_array_length(分ける(刈る(before), '\n')) - 1 AS z FROM 当て, json_each(出, '$.edits') x JOIN 組 ON 組.fi = 当て.fi AND 組.k = x.key WHERE x.value ->> 'status' = '書く' AND 組.kind <> 'insert';
CREATE TABLE 残る AS SELECT r.fi, r.n, r.a, r.z, s.i AS s FROM (SELECT *, json_array_length(分ける(前, '\n')) AS k FROM 範囲) r JOIN 行 s ON s.fi = r.fi AND s.i BETWEEN r.a AND r.z
  WHERE s.i + k - 1 <= (SELECT max(i) FROM 行 WHERE fi = r.fi) AND instr(s.l, 分ける(前, '\n') ->> 0) > 0 AND instr((SELECT 刈る(group_concat(l, char(10) ORDER BY i)) FROM 行 w WHERE w.fi = r.fi AND w.i BETWEEN s.i AND s.i + k - 1), 前) > 0
    AND NOT EXISTS (SELECT 1 FROM 直した d WHERE d.fi = r.fi AND s.i <= d.z AND d.a <= s.i + k - 1);
CREATE TABLE 確かめられない AS SELECT path, 終了 FROM 頁 LEFT JOIN 当て USING (fi) WHERE fi IN (SELECT fi FROM 範囲) AND json_type(出, '$.edits') IS NULL ORDER BY fi LIMIT 1;
CREATE VIEW 問題 AS SELECT '画面のファイル' AS 場所, path || ' の直す行を確かめられない' AS 理由, 'もう一度返事をする' AS 直し方, 2 AS 終了 FROM 確かめられない;
CREATE TABLE 箇所 AS SELECT fi, n, a, z, json_group_array(s ORDER BY s) AS rest, group_concat(s, '、' ORDER BY s) AS 並び FROM 残る GROUP BY fi, n;
CREATE VIEW 出す物(名前, 中身) AS SELECT '止め', json_object('終了', 2, '理由', path || ' の直す行を確かめられない(apply-fixes.js の終了コード ' || ifnull(終了, 'なし') || ')。', '次', 'step 3-2 から、もう一度返事をする。') FROM 確かめられない
  UNION ALL SELECT '残った箇所', json_quote(json_pretty(json_group_array(json_object('number', n, 'file', file, 'line', a, 'line_end', z, 'rest', json(rest)) ORDER BY fi, n), '  ')) FROM 箇所 JOIN 頁 USING (fi)
  UNION ALL SELECT '行', json_group_array('残る箇所: 指摘 ' || n || ' の範囲(' || a || '〜' || z || ' 行目)の ' || file || ' の ' || 並び || ' 行目にも同じ文があり、直しません' ORDER BY fi, n) FROM 箇所 JOIN 頁 USING (fi)
  UNION ALL SELECT '合格', json_quote('合格: 画面のファイル ' || (SELECT count(*) FROM 頁) || ' 件、直す指摘 ' || json_array_length(選.j, '$.fix') || ' 件(決められない ' || json_array_length(案.j, '$.unresolved') || ' 件)、直さない指摘 ' || json_array_length(案.j, '$.skip') || ' 件') FROM 案, 選
  UNION ALL SELECT '書き直した', json_quote('査読のあとに直しの組を書き直した指摘: ' || group_concat(n, '、' ORDER BY n)) FROM 書直 WHERE n NOT IN (SELECT n FROM 未決) HAVING count(*) > 0;
-- ■ 直しの組.sql
-- 直しの組を 1 行ずつの表にする。入力: 組([{path, file, edits: [直しの組]}])。改行は LF にそろえ、末尾に残った CR を除く
-- 表 組 の「中身」は、直しの組 1 つの中身の sha256。numbers は、同じ組にほかの番号が増えても値が変わらないように、入れない
CREATE TABLE 組 AS SELECT f.key AS fi, f.value ->> 'path' AS path, f.value ->> 'file' AS 先, CAST(e.key AS INTEGER) AS k, e.value -> 'numbers' AS numbers, ifnull(e.value ->> 'kind', 'replace') AS kind, ifnull(e.value ->> 'quote', '') AS quote,
    ifnull(e.value ->> 'occurrence', 1) AS occ, ifnull(e.value ->> 'before', '') AS before, ifnull(e.value ->> 'insert_after', '') AS ins, ifnull(e.value ->> 'after', '') AS after
  FROM ファイル, json_each(replace(replace(replace(replace(中身, '\\', char(57344)), '\r\n', '\n'), '\r"', '"'), char(57344), '\\')) f, json_each(f.value, '$.edits') e WHERE 名前 = '組';
ALTER TABLE 組 ADD COLUMN 中身 TEXT; UPDATE 組 SET 中身 = sha256(読み直す(json_array(kind, quote, occ, before, ins, after)));
CREATE TABLE 組の番号 AS SELECT DISTINCT fi, k, n.value AS n FROM 組, json_each(numbers) n;
