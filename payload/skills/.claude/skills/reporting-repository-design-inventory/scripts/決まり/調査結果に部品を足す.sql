-- 目的: 決まり/部品の候補.sql(動作:=入れる)で、人が認めた部品を画面の見た目の現状調査結果に足し、部品から決まる欄(組、部品のまとまり、保留、部品の総数、値の使いみちごとの見つかり方)と、内容の番号と、引用の一覧を作り直す
-- 使い方: 決まり/部品の候補.sql が「-- 後に:」で読む
-- 出すもの: 表「新しい調査結果」(v)。入れる部品がないときは、0 行
CREATE TABLE 足す AS SELECT row_number() OVER (ORDER BY 初) - 1 + (SELECT count(*) FROM 部品表) i, 入れる部品.v FROM 入れる部品, 残り, 引 WHERE 動作 = '入れる' AND 件数 = 0 AND (SELECT 戻した形 FROM 調査) IS NOT NULL;
INSERT INTO 部品表 SELECT i, v FROM 足す;
-- 組は、同じタグで、クラスの半分以上が重なる部品の 2 つと、部品の仕組みのタグが同じ部品の 2 つ
CREATE TABLE 組部 AS SELECT i, v, v ->> 'id' id, v ->> 'タグ' タグ, ifnull(v ->> '仕組みのタグ', 0) 仕, json_array_length(v, '$.クラス') 級, min(i) OVER (PARTITION BY v ->> 'タグ') 頭 FROM 部品表 WHERE EXISTS(SELECT 1 FROM 足す);
CREATE UNIQUE INDEX 組部の鍵 ON 組部(i);
CREATE TABLE 組級 AS SELECT DISTINCT 頭, c.value c, i FROM 組部, json_each(v, '$.クラス') c;
CREATE INDEX 組級の鍵 ON 組級(頭, c, i);
CREATE TABLE 組対 AS SELECT row_number() OVER (ORDER BY a.頭, x, y) n, x, y, 重, a.仕 AND b.仕 仕, 重 = min(a.級, b.級) 含 FROM (SELECT x, y, sum(重) 重 FROM (SELECT a.i x, b.i y, 1 重 FROM 組級 a JOIN 組級 b ON b.頭 = a.頭 AND b.c = a.c AND b.i > a.i
    UNION ALL SELECT a.i, b.i, 0 FROM 組部 a JOIN 組部 b ON b.頭 = a.頭 AND b.i > a.i WHERE a.仕 AND b.仕) GROUP BY x, y) JOIN 組部 a ON a.i = x JOIN 組部 b ON b.i = y WHERE (a.仕 AND b.仕) OR 重 * 2 >= a.級 + b.級 - 重;
INSERT INTO 番の元 SELECT 5, '組', n - 1, json_object('id', printf('P%03d', n), '部品', json_array(a.id, b.id), '重なり', json((SELECT json_group_array(value ORDER BY key) FROM json_each(a.v, '$.クラス') WHERE value IN (SELECT value FROM json_each(b.v, '$.クラス')))),
  '答え', iif(p.仕 OR 含, 'はい', '決まらない'), '理由', CASE WHEN p.仕 THEN '部品の仕組みのタグが同じで、種類の属性かクラスだけが違う' WHEN 含 THEN '一方のクラスを、もう一方がすべて持つ' ELSE '一部のクラスだけが同じ' END) FROM 組対 p JOIN 組部 a ON a.i = x JOIN 組部 b ON b.i = y;
-- まとまりは、答えが「はい」の組でつながる部品の集まり。よく使われるまとまりが、小さい番号を持つ
CREATE TABLE 組辺 AS WITH 並び AS (SELECT i, lag(i) OVER (PARTITION BY 頭 ORDER BY i) 前 FROM 組部 WHERE 仕), 辺(a, b) AS (SELECT x, y FROM 組対 WHERE 含 AND NOT 仕 UNION ALL SELECT 前, i FROM 並び WHERE 前 IS NOT NULL) SELECT a, b FROM 辺 UNION SELECT b, a FROM 辺;
CREATE INDEX 組辺の鍵 ON 組辺(a);
CREATE TABLE 組根 AS WITH RECURSIVE 筋(i, r) AS (SELECT i, i FROM 組部 UNION SELECT b, r FROM 筋 JOIN 組辺 ON a = i WHERE b > r) SELECT i, min(r) r FROM 筋 GROUP BY i;
INSERT INTO 番の元 SELECT 4, '部品のまとまり', row_number() OVER (ORDER BY 数 DESC, r) - 1, json_object('id', printf('G%03d', row_number() OVER (ORDER BY 数 DESC, r)), 'タグ', タグ, '回数', 数, '変種', json(変)) FROM (SELECT r, sum(v ->> '回数') 数, json_group_array(id ORDER BY i) 変 FROM 組根 JOIN 組部 USING (i) GROUP BY r) JOIN (SELECT i, タグ FROM 組部) ON i = r;
INSERT INTO 番の元 SELECT 3, '部品', i, v FROM 組部;
-- 引用のある所。並び(類、甲、乙)が、引用の一覧の並びを決める。前の「同じ部品かが決まらない組」の保留は、作り直した保留に置き換える
CREATE TABLE 新所 AS SELECT 類, 番 甲, 0 乙, a, b, json_remove(o, '$.引用の番号') o FROM 調査の所 WHERE EXISTS(SELECT 1 FROM 足す) AND NOT (類 = 5 AND o ->> '種類' = '同じ部品かが決まらない組')
  UNION ALL SELECT 3, 1000000000 + i, o.key, NULL, i, o.value FROM 足す, json_each(v, '$.出現') o
  UNION ALL SELECT 5, 1000000000 + n, 0, NULL, NULL, json_object('種類', '同じ部品かが決まらない組', '何が', 名1 || ' と ' || 名2, 'なぜ', '一部のクラスだけが同じで、同じ部品の変種かが決まらない', '人が渡すもの', '同じ部品としてまとめるか、別の部品とするかの決定', '回数', 1, 'ファイル', 初 ->> 'ファイル', '行', 初 ->> '行', '引用', 初 ->> '引用')
    FROM (SELECT n, a.v -> '$.出現[0]' 初, a.タグ || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(a.v, '$.クラス')), '') 名1, b.タグ || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(b.v, '$.クラス')), '') 名2 FROM 組対 p JOIN 組部 a ON a.i = x JOIN 組部 b ON b.i = y WHERE NOT p.仕 AND NOT 含);
CREATE INDEX 新所の鍵 ON 新所(類, 甲, 乙);
INSERT INTO 番の元 SELECT 9, '保留', row_number() OVER (ORDER BY 甲) - 1, o FROM 新所 WHERE 類 = 5;
INSERT INTO 番の元 SELECT 順, 名, e.key, e.value FROM 調査, (SELECT 1 順, '調べた範囲のファイル' 名, '$.調べた範囲.ファイル' p UNION ALL SELECT 6, 'CSS変数', '$.CSS変数' UNION ALL SELECT 7, '外部の読み込み', '$.外部.読み込み' UNION ALL SELECT 8, '文書の候補', '$.文書の候補'), json_each(戻した形, p) e WHERE EXISTS(SELECT 1 FROM 足す)
  UNION ALL SELECT 2, '値の ' || c.key, e.key, e.value FROM 調査, json_each(戻した形, '$.値') c, json_each(c.value) e WHERE EXISTS(SELECT 1 FROM 足す);
CREATE TABLE 新番 AS SELECT 順, 名, i, json_object('id', id, '内容の番号', 番) 頭 FROM 番号;
CREATE UNIQUE INDEX 新番の鍵 ON 新番(順, 名, i);
-- 引用は、行ごとに 1 件とし、同じファイルと行と文の引用を 1 件にまとめる
CREATE TABLE 新引 AS SELECT 類, 甲, 乙, k, f, n, q, row_number() OVER (ORDER BY 類, 甲, 乙, k) 順 FROM (
  SELECT 類, 甲, 乙, x.k, x.f, x.n, 刈る(x.q) q FROM 新所 JOIN 調査の指 x ON x.番 = 甲 WHERE 甲 < 1000000000
  UNION ALL SELECT 類, 甲, 乙, l.key, o ->> 'ファイル', (o ->> '行') + l.key, 刈る(l.value) FROM 新所, json_each(分ける(o ->> '引用', '\r?\n')) l WHERE 甲 >= 1000000000) WHERE q <> '';
CREATE TABLE 新引用 AS SELECT f, n, q, printf('Q%03d', 位) id, 位, 'q-' || substr(sha256(刈る(NFC(f)) || char(10) || 刈る(NFC(q)) || iif(何 > 1, char(10) || 何, '')), 1, 16) 番 FROM (SELECT *, row_number() OVER (PARTITION BY 刈る(NFC(f)), 刈る(NFC(q)) ORDER BY 位) 何 FROM (SELECT f, n, q, row_number() OVER (ORDER BY min(順)) 位 FROM 新引 GROUP BY f, n, q));
CREATE UNIQUE INDEX 新引用の鍵 ON 新引用(f, n, q);
CREATE TABLE 新指 AS SELECT 類, 甲, 乙, json_group_array(id ORDER BY k) 番 FROM 新引 JOIN 新引用 USING (f, n, q) GROUP BY 類, 甲, 乙;
CREATE UNIQUE INDEX 新指の鍵 ON 新指(類, 甲, 乙);
CREATE TABLE 新項 AS SELECT 類, a, b, 甲, 乙, json_set(iif(類 = 5, json_remove(o, '$.引用'), json_remove(o, '$.ファイル', '$.行', '$.引用')), '$.引用の番号', json(ifnull(番, '[]'))) v, row_number() OVER (PARTITION BY 類 ORDER BY 甲, 乙) - 1 位 FROM 新所 LEFT JOIN 新指 USING (類, 甲, 乙);
CREATE INDEX 新項の鍵 ON 新項(類, a, b);
CREATE INDEX 新項の位の鍵 ON 新項(類, 位);
-- 新項の b と 位 は型のない列で、そのまま i(整数)と比べると索引が使われないので、+i で比べる
-- 番号の 2 つの欄を頭に置く。空の値(null)の欄を残すために、字でつなぐ
CREATE TABLE 新束 AS SELECT 順, 名, json_group_array(json(substr(頭, 1, length(頭) - 1) || ',' || substr(json_remove(v, '$.id', '$.内容の番号'), 2)) ORDER BY i) v FROM (
  SELECT 順, 名, i, 頭, CASE 順 WHEN 2 THEN json_set(v, '$.出現', json((SELECT json_group_array(json(x.v) ORDER BY 甲) FROM 新項 x WHERE 類 = 1 AND a = substr(名, 4) AND b = +i)))
      WHEN 3 THEN json_set(v, '$.出現', json((SELECT json_group_array(json(x.v) ORDER BY 甲, 乙) FROM 新項 x WHERE 類 = 3 AND a IS NULL AND b = +i)))
      WHEN 6 THEN (SELECT x.v FROM 新項 x WHERE 類 = 2 AND 位 = +i) WHEN 7 THEN (SELECT x.v FROM 新項 x WHERE 類 = 4 AND 位 = +i) WHEN 9 THEN (SELECT x.v FROM 新項 x WHERE 類 = 5 AND 位 = +i) ELSE v END v
  FROM 番の元 JOIN 新番 USING (順, 名, i)) GROUP BY 順, 名;
CREATE TABLE 新しい調査結果 AS SELECT json_set(中身, '$.調べた範囲.ファイル', json(ifnull((SELECT v FROM 新束 WHERE 順 = 1), '[]')), '$.調べた範囲.部品の総数', (SELECT count(*) FROM 部品表),
  '$.値', json((SELECT json_group_object(key, json(ifnull(b.v, '[]')) ORDER BY id) FROM json_each(中身, '$.値') c LEFT JOIN 新束 b ON b.順 = 2 AND b.名 = '値の ' || c.key)),
  '$.CSS変数', json(ifnull((SELECT v FROM 新束 WHERE 順 = 6), '[]')), '$.部品', json((SELECT v FROM 新束 WHERE 順 = 3)), '$.組', json(ifnull((SELECT v FROM 新束 WHERE 順 = 5), '[]')), '$.外部.読み込み', json(ifnull((SELECT v FROM 新束 WHERE 順 = 7), '[]')),
  '$.文書の候補', json(ifnull((SELECT v FROM 新束 WHERE 順 = 8), '[]')), '$.保留', json(ifnull((SELECT v FROM 新束 WHERE 順 = 9), '[]')), '$.部品のまとまり', json((SELECT v FROM 新束 WHERE 順 = 4)),
  '$.値の使いみちごとの見つかり方', json((SELECT json_group_array(json(v) ORDER BY u) FROM 見つかり方)),
  '$.引用の一覧', json((SELECT json_group_array(json_object('id', id, '内容の番号', 番, 'ファイル', f, '行', n, '引用', q) ORDER BY 位) FROM 新引用))) v FROM 調査 WHERE EXISTS(SELECT 1 FROM 足す);
