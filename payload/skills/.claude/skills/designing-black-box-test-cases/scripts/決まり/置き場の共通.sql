-- 資料の置き場(ファイルと見出し)を、見出しの単位の行の範囲にする。置き場の見出し.sql と チャットの報告.sql が先に読む
-- 使う側は、置き場元(場所の配列の JSON, 作業フォルダ, 種類。NULL は全部)に 1 行を入れる。結果は view 見出しの結果(順, 情報, 種類, ファイル, 見出し, 行の範囲)と 置き場の外れ(順, 文)
CREATE TABLE 置き場元(場所 TEXT, root TEXT, 種類 TEXT);
CREATE TABLE 資料(道,t);
CREATE INDEX 資料の索引 ON 資料(道);
CREATE TABLE 資料の行(道,n,行,全);
CREATE INDEX 資料の行の索引 ON 資料の行(道,n);
CREATE TABLE 囲みの印(道,n,印,k);
CREATE INDEX 囲みの印の索引 ON 囲みの印(道,k);
CREATE TABLE 囲み(道,k,n,開き);
CREATE INDEX 囲みの索引 ON 囲み(道,n);
CREATE TABLE 見出し行(道,開始,深さ,名);
CREATE INDEX 見出し行の索引 ON 見出し行(道,開始);
CREATE TABLE 見出し(道,開始,深さ,名,終わり);
CREATE INDEX 見出しの索引 ON 見出し(道,名);
CREATE TABLE 範囲つき(i,開始,名,範囲,a,b);
CREATE INDEX 範囲つきの索引 ON 範囲つき(i);
CREATE TABLE まとめ(順,種類,ファイル,名,範囲,a,b);
CREATE INDEX まとめの索引 ON まとめ(順);
CREATE TABLE 頂(順,頂);
CREATE INDEX 頂の索引 ON 頂(順);
CREATE VIEW 置き AS SELECT e.key AS i, e.value ->> '$."情報"' AS 情報, json_type(e.value, '$."情報"') AS 情報の型, e.value ->> '$."種類"' AS 種類, e.value ->> '$."ファイル"' AS ファイル,
    刈る(NFC(ifnull(e.value ->> '$."見出し"', ''))) AS 名, e.value ->> '$."行の範囲"' AS 範囲, つなぐ(m.root, e.value ->> '$."ファイル"') AS 道
  FROM 置き場元 m, json_each(m.場所) e WHERE m.種類 IS NULL OR e.value ->> '$."種類"' = m.種類;
CREATE VIEW 資料の計 AS SELECT DISTINCT 道, 全文(道) AS t FROM 置き;
CREATE VIEW 資料の行の計 AS WITH x AS MATERIALIZED (SELECT 道, 分ける(CASE WHEN substr(t, 1, 1) = char(65279) THEN substr(t, 2) ELSE t END, '\r?\n') AS j FROM 資料 WHERE t IS NOT NULL),
    y AS MATERIALIZED (SELECT 道, j, json_array_length(j) AS 全 FROM x)
  SELECT 道, l.key + 1 AS n, l.value AS 行, 全 FROM y, json_each(y.j) l WHERE NOT (l.key + 1 = 全 AND l.value = '');
CREATE VIEW 囲みの印の計 AS SELECT 道, n, 印, row_number() OVER (PARTITION BY 道 ORDER BY n) AS k FROM (SELECT 道, n, 全部の語('^\s*(`{3,}|~{3,})', 行) ->> 0 AS 印 FROM 資料の行) WHERE 印 IS NOT NULL;
-- コードの囲みは、同じ記号で、開いたときと同じ長さ以上の行だけで閉じる
CREATE VIEW 囲みの計(道, k, n, 開き) AS WITH RECURSIVE s(道, k, n, 開き) AS (
  SELECT 道, k, n, 印 FROM 囲みの印 WHERE k = 1
  UNION ALL SELECT p.道, p.k, p.n, CASE WHEN s.開き IS NULL THEN p.印 WHEN substr(p.印, 1, 1) = substr(s.開き, 1, 1) AND length(p.印) >= length(s.開き) THEN NULL ELSE s.開き END
    FROM s JOIN 囲みの印 p ON p.道 = s.道 AND p.k = s.k + 1)
  SELECT * FROM s;
CREATE VIEW 見出し行の計 AS SELECT 道, n AS 開始, 深さ, 刈る(NFC(名)) AS 名 FROM (
    SELECT 道, n, length(全部の語('^(#{1,6})\s', 行) ->> 0) AS 深さ, 全部の語('^#{1,6}\s+(.*?)(?:\s+#+)?\s*$', 行) ->> 0 AS 名 FROM 資料の行 WHERE substr(行, 1, 1) = '#') h
  WHERE 名 IS NOT NULL AND (SELECT 開き FROM 囲み f WHERE f.道 = h.道 AND f.n < h.n ORDER BY f.n DESC LIMIT 1) IS NULL;
CREATE VIEW 見出しの計 AS SELECT 道, 開始, 深さ, 名, ifnull((SELECT min(x.開始) - 1 FROM 見出し行 x WHERE x.道 = h.道 AND x.開始 > h.開始 AND x.深さ <= h.深さ), (SELECT count(*) FROM 資料の行 r WHERE r.道 = h.道)) AS 終わり FROM 見出し行 h;
CREATE VIEW 名の一致 AS
  SELECT p.i, h.開始, h.終わり, h.名 FROM 置き p JOIN 見出し h ON h.道 = p.道 WHERE p.名 = '' AND h.深さ <= 2
  UNION ALL SELECT p.i, h.開始, h.終わり, h.名 FROM 置き p JOIN 見出し h ON h.道 = p.道 AND h.名 = p.名 WHERE p.名 <> ''
  -- 引用の見出しは番号を省いて書かれることがあるので、頭の章の番号を除いて比べる
  UNION ALL SELECT p.i, h.開始, h.終わり, h.名 FROM 置き p JOIN 見出し h ON h.道 = p.道
      AND 全部の語('^(?:\d+(?:[.-]\d+)*[.)]?\s+)?([\s\S]*)$', h.名) ->> 0 = 全部の語('^(?:\d+(?:[.-]\d+)*[.)]?\s+)?([\s\S]*)$', p.名) ->> 0
    WHERE p.名 <> '' AND NOT EXISTS (SELECT 1 FROM 見出し x WHERE x.道 = p.道 AND x.名 = p.名);
CREATE VIEW 範囲つきの計 AS SELECT i, 開始, 名, CASE WHEN 開始 = 終わり THEN '' || 開始 ELSE 開始 || '-' || 終わり END AS 範囲, 開始 AS a, 終わり AS b FROM 名の一致;
CREATE VIEW 当たり AS
  SELECT p.i, x.名, x.範囲, x.a, x.b FROM 置き p JOIN 範囲つき x ON x.i = p.i
    WHERE p.名 = '' OR x.範囲 IS p.範囲 OR NOT EXISTS (SELECT 1 FROM 範囲つき y WHERE y.i = p.i AND y.範囲 IS p.範囲)
  -- 見出しの指定がなく、深さ 1 と 2 の見出しもないファイルは、全部
  UNION ALL SELECT p.i, '', CASE WHEN c <= 1 THEN '1' ELSE '1-' || c END, 1, max(c, 1) FROM (SELECT p.*, (SELECT count(*) FROM 資料の行 r WHERE r.道 = p.道) AS c FROM 置き p) p
    WHERE p.名 = '' AND (SELECT t FROM 資料 d WHERE d.道 = p.道) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 範囲つき x WHERE x.i = p.i);
CREATE VIEW 置き場の外れ AS SELECT min(i) AS 順, 文 FROM (
    SELECT i, 'ファイルを読めない: ' || ファイル AS 文 FROM 置き p WHERE (SELECT t FROM 資料 d WHERE d.道 = p.道) IS NULL
    UNION ALL SELECT i, '見出し「' || 名 || '」が無い: ' || ファイル FROM 置き p WHERE 名 <> '' AND (SELECT t FROM 資料 d WHERE d.道 = p.道) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM 範囲つき x WHERE x.i = p.i)) GROUP BY 文;
CREATE VIEW 並び AS SELECT p.i * 1000000 + h.a AS 順, p.種類, p.ファイル, h.名, h.範囲, h.a, h.b, p.情報, p.情報の型 FROM 当たり h JOIN 置き p ON p.i = h.i;
-- 同じ見出しは 1 件にまとめる。名は、最初に当たった置き場のもの
CREATE VIEW まとめの計 AS SELECT min(順) AS 順, 種類, ファイル, 名, 範囲, a, b FROM 並び GROUP BY 種類, ファイル, 範囲;
-- ほかの見出しの範囲に含まれる見出しは、外側の見出しにまとめる(同じ行を 2 回読まないため)
CREATE VIEW 親見出し AS SELECT 順, (SELECT o.順 FROM まとめ o WHERE o.順 <> m.順 AND o.種類 IS m.種類 AND o.ファイル = m.ファイル AND o.a <= m.a AND m.b <= o.b ORDER BY o.順 LIMIT 1) AS 親 FROM まとめ m;
CREATE VIEW 頂の計(順, 頂) AS WITH RECURSIVE s(順, 今, 親) AS (
  SELECT 順, 順, 親 FROM 親見出し UNION ALL SELECT s.順, p.順, p.親 FROM s JOIN 親見出し p ON p.順 = s.親)
  SELECT 順, 今 FROM s WHERE 親 IS NULL;
CREATE VIEW 情報の行 AS SELECT t.頂, (m.順 <> t.頂) AS 内, m.順 AS 組, x.順, f.key AS k, f.value AS 名
  FROM 並び x JOIN まとめ m ON m.種類 IS x.種類 AND m.ファイル = x.ファイル AND m.範囲 = x.範囲 JOIN 頂 t ON t.順 = m.順,
    json_each(CASE WHEN x.情報の型 = 'array' THEN x.情報 ELSE json_array(x.情報) END) f
  WHERE ifnull(f.value, '') NOT IN ('', 0);
CREATE VIEW 見出しの結果 AS SELECT m.順, (SELECT json_group_array(名 ORDER BY 始め) FROM (SELECT 名, min(printf('%d %012d %012d %06d', 内, 組, 順, k)) AS 始め FROM 情報の行 r WHERE r.頂 = m.順 GROUP BY 名)) AS 情報,
    m.種類, m.ファイル, m.名 AS 見出し, m.範囲 AS 行の範囲 FROM まとめ m WHERE (SELECT 頂 FROM 頂 t WHERE t.順 = m.順) = m.順;
CREATE TRIGGER 置き場を読む AFTER INSERT ON 置き場元 BEGIN
  INSERT INTO 資料 SELECT * FROM 資料の計;
  INSERT INTO 資料の行 SELECT * FROM 資料の行の計;
  INSERT INTO 囲みの印 SELECT * FROM 囲みの印の計;
  INSERT INTO 囲み SELECT * FROM 囲みの計;
  INSERT INTO 見出し行 SELECT * FROM 見出し行の計;
  INSERT INTO 見出し SELECT * FROM 見出しの計;
  INSERT INTO 範囲つき SELECT * FROM 範囲つきの計;
  INSERT INTO まとめ SELECT * FROM まとめの計;
  INSERT INTO 頂 SELECT * FROM 頂の計;
END;
