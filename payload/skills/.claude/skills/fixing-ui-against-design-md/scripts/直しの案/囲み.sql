-- 先に: 直しの組.sql
-- 先に: 案.sql
-- 先に: 当てた中身.sql
-- 2 件以上の指摘の直しにより、同じ class の囲みが入れ子になるかを、共通の決まり 決まり/囲みの差.sql で数えるための対(b と a)を出す。入力: 単([{fi, n, 後}]。指摘 1 件の直しだけを当てた中身)、増([{fi, n, 入れ子: [その中身で増えた入れ子の class]}])、入れ子([{fi, 入れ子: [増えた入れ子の class]}])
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
