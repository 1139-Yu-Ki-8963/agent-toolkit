-- 作業の前と後の部品の一覧を組にして、変わった、増えた、消えた、つられて変わったに分け、同じ変更をまとめる。画面の記録.mjs の pairParts と compareParts が使う
-- 引数: 部品:=<{ 前: [部品], 後: [部品] }。部品は { 種類, 名前あり, 名前, 道筋, 目印, 親, 箱, 場所, 丸め, 値: [[項目, 型, 字]] }。部品の番号は配列の順>
-- 終了コード: 0 は決めた。出す物の 答え は { 組: [[前の番号, 後の番号]], 一覧: [{ 種類, 変更: [[項目, 前, 後]], 場所: [[前の番号, 後の番号]] }], つられ: [後の番号] }
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('部品');
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 部品(側 INTEGER, i INTEGER, 種類 TEXT, 名前あり INTEGER, 名前 TEXT, 道筋 TEXT, 親 INTEGER, 箱 INTEGER, x REAL, y REAL, w REAL, h REAL, 丸幅 TEXT, 丸高 TEXT, 丸左 TEXT, 丸上 TEXT, k1 TEXT, k2 TEXT, k3 TEXT, k4 TEXT, PRIMARY KEY(側, i)) WITHOUT ROWID;
INSERT INTO 部品 SELECT s.側, e.key, e.value->>'$.種類', e.value->>'$.名前あり', e.value->>'$.名前', e.value->>'$.道筋', e.value->>'$.親', e.value->>'$.箱',
    e.value->>'$.場所[0]', e.value->>'$.場所[1]', e.value->>'$.場所[2]', e.value->>'$.場所[3]', e.value->>'$.丸め[0]', e.value->>'$.丸め[1]', e.value->>'$.丸位置[0]', e.value->>'$.丸位置[1]',
    (e.value->>'$.種類') || '|' || (e.value->>'$.目印'),
    (e.value->>'$.種類') || '|' || (e.value->>'$.道筋') || '|' || (e.value->>'$.名前'),
    CASE WHEN e.value->>'$.名前あり' THEN (e.value->>'$.種類') || '|' || (e.value->>'$.名前') END,
    (e.value->>'$.種類') || '|' || (e.value->>'$.道筋')
  FROM ファイル f, (SELECT 0 AS 側, '$."前"' AS p UNION ALL SELECT 1, '$."後"') s, json_each(f.中身, s.p) e WHERE f.名前 = '部品';
CREATE TABLE 欄値(側 INTEGER, i INTEGER, n INTEGER, k TEXT, t TEXT, s TEXT, PRIMARY KEY(側, i, k)) WITHOUT ROWID;
INSERT INTO 欄値 SELECT s.側, e.key, v.key, v.value->>0, v.value->>1, v.value->>2
  FROM ファイル f, (SELECT 0 AS 側, '$."前"' AS p UNION ALL SELECT 1, '$."後"') s, json_each(f.中身, s.p) e, json_each(e.value, '$.値') v WHERE f.名前 = '部品';

-- 組: 確かな手掛かりから順に、同じ手掛かりを持つ残りの部品を、文書の順に組にする
CREATE TABLE 組(回 INTEGER, i INTEGER PRIMARY KEY, j INTEGER UNIQUE);
INSERT INTO 組 SELECT 1, a.i, b.i FROM
  (SELECT i, k1 AS k, row_number() OVER (PARTITION BY k1 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND k1 IS NOT NULL) a JOIN
  (SELECT i, k1 AS k, row_number() OVER (PARTITION BY k1 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND k1 IS NOT NULL) b USING (k, r);
INSERT INTO 組 SELECT 2, a.i, b.i FROM
  (SELECT i, k2 AS k, row_number() OVER (PARTITION BY k2 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND i NOT IN (SELECT i FROM 組)) a JOIN
  (SELECT i, k2 AS k, row_number() OVER (PARTITION BY k2 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND i NOT IN (SELECT j FROM 組)) b USING (k, r);
INSERT INTO 組 SELECT 3, a.i, b.i FROM
  (SELECT i, k3 AS k, row_number() OVER (PARTITION BY k3 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND k3 IS NOT NULL AND i NOT IN (SELECT i FROM 組)) a JOIN
  (SELECT i, k3 AS k, row_number() OVER (PARTITION BY k3 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND k3 IS NOT NULL AND i NOT IN (SELECT j FROM 組)) b USING (k, r);
INSERT INTO 組 SELECT 4, a.i, b.i FROM
  (SELECT i, k4 AS k, row_number() OVER (PARTITION BY k4 ORDER BY i) AS r FROM 部品 WHERE 側 = 0 AND i NOT IN (SELECT i FROM 組)) a JOIN
  (SELECT i, k4 AS k, row_number() OVER (PARTITION BY k4 ORDER BY i) AS r FROM 部品 WHERE 側 = 1 AND i NOT IN (SELECT j FROM 組)) b USING (k, r);

-- 組の値の違い(両方にある項目だけ)
CREATE TABLE 生の違い AS SELECT p.i, p.j, b.n, b.k AS 項目, ifnull(nullif(a.s, ''), 'なし') AS 前, ifnull(nullif(b.s, ''), 'なし') AS 後
  FROM 組 p JOIN 欄値 b ON b.側 = 1 AND b.i = p.j JOIN 欄値 a ON a.側 = 0 AND a.i = p.i AND a.k = b.k WHERE a.t <> b.t OR a.s <> b.s;
-- 4 つの値を持つ項目は、変わった辺か角だけを、場所の名前を付けて出す。4 つが同じ値から同じ値へ変わったときは、1 行のままにする
CREATE TABLE 辺の名(項目 TEXT, m INTEGER, 名 TEXT, PRIMARY KEY(項目, m)) WITHOUT ROWID;
INSERT INTO 辺の名 VALUES
  ('内側の余白', 0, '上の内側の余白'), ('内側の余白', 1, '右の内側の余白'), ('内側の余白', 2, '下の内側の余白'), ('内側の余白', 3, '左の内側の余白'),
  ('角丸', 0, '左上の角丸'), ('角丸', 1, '右上の角丸'), ('角丸', 2, '右下の角丸'), ('角丸', 3, '左下の角丸'),
  ('枠の線', 0, '上の枠の線'), ('枠の線', 1, '右の枠の線'), ('枠の線', 2, '下の枠の線'), ('枠の線', 3, '左の枠の線');
CREATE TABLE 字分け AS SELECT 項目, 字, '[' || replace(json_quote(字), ' ', '","') || ']' AS a FROM (
  SELECT 項目, 前 AS 字 FROM 生の違い WHERE 項目 IN (SELECT 項目 FROM 辺の名) UNION SELECT 項目, 後 FROM 生の違い WHERE 項目 IN (SELECT 項目 FROM 辺の名));
CREATE TABLE 辺の値(項目 TEXT, 字 TEXT, m INTEGER, v TEXT, PRIMARY KEY(項目, 字, m)) WITHOUT ROWID;
-- 余白と角丸: 空白で 4 つに分かれなければ、4 つとも同じ値
INSERT INTO 辺の値 SELECT s.項目, s.字, n.m, CASE WHEN json_array_length(s.a) = 4 THEN s.a ->> n.m ELSE s.字 END
  FROM 字分け s JOIN 辺の名 n USING (項目) WHERE s.項目 <> '枠の線';
-- 枠の線は「太さ(1 つか 4 つ) 色」か「なし」。辺ごとの「太さ 色」か「なし」にする。どちらの形でもない字は、辺に分けない
INSERT INTO 辺の値 SELECT '枠の線', 字, m.value, 'なし' FROM 字分け, json_each('[0,1,2,3]') m WHERE 項目 = '枠の線' AND 字 = 'なし';
INSERT INTO 辺の値
  WITH 分け AS (SELECT 字, a, a ->> 0 AS t0, a ->> 1 AS t1, a ->> 2 AS t2, a ->> 3 AS t3, json_array_length(a) AS c FROM 字分け WHERE 項目 = '枠の線' AND 字 <> 'なし'),
  形 AS (SELECT *, substr(字, length(t0) + length(t1) + length(t2) + length(t3) + 5) AS 色4, substr(字, length(t0) + 2) AS 色1 FROM 分け),
  型 AS (SELECT *,
    c >= 5 AND t0 <> '' AND t0 NOT GLOB '*[^0-9.]*' AND t1 <> '' AND t1 NOT GLOB '*[^0-9.]*' AND t2 <> '' AND t2 NOT GLOB '*[^0-9.]*' AND t3 <> '' AND t3 NOT GLOB '*[^0-9.]*'
      AND 色4 <> '' AND instr(色4, char(10)) = 0 AND instr(色4, char(13)) = 0 AS 四つ,
    c >= 2 AND t0 <> '' AND t0 NOT GLOB '*[^0-9.]*' AND 色1 <> '' AND instr(色1, char(10)) = 0 AND instr(色1, char(13)) = 0 AS 一つ
    FROM 形),
  太さ AS (SELECT 字, m.value AS m, CASE WHEN 四つ THEN a ->> m.value ELSE t0 END AS w, CASE WHEN 四つ THEN 色4 ELSE 色1 END AS 色
    FROM 型, json_each('[0,1,2,3]') m WHERE 四つ OR 一つ)
  SELECT '枠の線', 字, m, CASE WHEN length(w) - length(replace(w, '.', '')) <= 1 AND CAST(w AS REAL) <> 0 THEN w || ' ' || 色 ELSE 'なし' END FROM 太さ;
CREATE TABLE 分ける AS SELECT d.j, d.項目 FROM 生の違い d
  WHERE d.項目 IN (SELECT 項目 FROM 辺の名)
    AND EXISTS(SELECT 1 FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.前) AND EXISTS(SELECT 1 FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.後)
    AND ((SELECT count(DISTINCT v) FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.前) > 1 OR (SELECT count(DISTINCT v) FROM 辺の値 v WHERE v.項目 = d.項目 AND v.字 = d.後) > 1);
CREATE TABLE 違う値 AS
  SELECT i, j, n * 4 AS n, 項目, 前, 後 FROM 生の違い d WHERE NOT EXISTS(SELECT 1 FROM 分ける s WHERE s.j = d.j AND s.項目 = d.項目)
  UNION ALL SELECT d.i, d.j, d.n * 4 + e.m, e.名, a.v, b.v FROM 分ける s JOIN 生の違い d ON d.j = s.j AND d.項目 = s.項目
    JOIN 辺の名 e ON e.項目 = d.項目 JOIN 辺の値 a ON a.項目 = d.項目 AND a.字 = d.前 AND a.m = e.m JOIN 辺の値 b ON b.項目 = d.項目 AND b.字 = d.後 AND b.m = e.m
    WHERE a.v <> b.v;
CREATE INDEX 違う値の番号 ON 違う値(j, n);
CREATE TABLE 値変わり(j INTEGER PRIMARY KEY);
INSERT INTO 値変わり SELECT DISTINCT j FROM 違う値;
-- 値が同じ組の、大きさ(箱がある組だけ)と位置の違い
CREATE TABLE 大きさ AS
  SELECT g.j, 1 AS n, '幅' AS 項目, a.丸幅 AS 前, b.丸幅 AS 後 FROM 組 g JOIN 部品 a ON a.側 = 0 AND a.i = g.i JOIN 部品 b ON b.側 = 1 AND b.i = g.j WHERE a.箱 AND b.箱 AND abs(a.w - b.w) >= 1
  UNION ALL SELECT g.j, 2, '高さ', a.丸高, b.丸高 FROM 組 g JOIN 部品 a ON a.側 = 0 AND a.i = g.i JOIN 部品 b ON b.側 = 1 AND b.i = g.j WHERE a.箱 AND b.箱 AND abs(a.h - b.h) >= 1;
CREATE INDEX 大きさの番号 ON 大きさ(j, n);
CREATE TABLE 大きさだけ AS SELECT g.i, g.j, EXISTS(SELECT 1 FROM 大きさ s WHERE s.j = g.j) AS 大きさあり
  FROM 組 g JOIN 部品 a ON a.側 = 0 AND a.i = g.i JOIN 部品 b ON b.側 = 1 AND b.i = g.j
  WHERE g.j NOT IN (SELECT j FROM 値変わり) AND (EXISTS(SELECT 1 FROM 大きさ s WHERE s.j = g.j) OR abs(a.x - b.x) >= 1 OR abs(a.y - b.y) >= 1);

-- 中の部品が変わったか、増えたか、消えた囲み(後の部品の番号)
CREATE TABLE 触れた(j INTEGER PRIMARY KEY);
WITH RECURSIVE 上(j) AS (
  SELECT 親 FROM 部品 WHERE 側 = 1 AND 親 IS NOT NULL AND (i IN (SELECT j FROM 値変わり) OR i NOT IN (SELECT j FROM 組))
  UNION SELECT p.親 FROM 上 JOIN 部品 p ON p.側 = 1 AND p.i = 上.j WHERE p.親 IS NOT NULL),
下(i) AS (
  SELECT 親 FROM 部品 WHERE 側 = 0 AND 親 IS NOT NULL AND i NOT IN (SELECT i FROM 組)
  UNION SELECT p.親 FROM 下 JOIN 部品 p ON p.側 = 0 AND p.i = 下.i WHERE p.親 IS NOT NULL)
INSERT OR IGNORE INTO 触れた SELECT j FROM 上 UNION SELECT g.j FROM 下 JOIN 組 g ON g.i = 下.i;
-- 理由のない大きさの変化: 触れていない部品のうち、内側に同じ部品がない物(内側の変化は、外の囲みの理由になる)
CREATE TABLE 候補(j INTEGER PRIMARY KEY);
INSERT INTO 候補 SELECT j FROM 大きさだけ WHERE 大きさあり AND j NOT IN (SELECT j FROM 触れた);
CREATE TABLE 理由なし(j INTEGER PRIMARY KEY);
WITH RECURSIVE 上(j) AS (
  SELECT p.親 FROM 部品 p WHERE p.側 = 1 AND p.親 IS NOT NULL AND p.i IN (SELECT j FROM 候補)
  UNION SELECT p.親 FROM 上 JOIN 部品 p ON p.側 = 1 AND p.i = 上.j WHERE p.親 IS NOT NULL)
INSERT INTO 理由なし SELECT j FROM 候補 WHERE j NOT IN (SELECT j FROM 上);

-- その部品だけが動いた: 囲みも、同じ囲みの中の隣の部品も、位置と大きさが変わらず、増減もない
CREATE TABLE 祖先(側 INTEGER, i INTEGER, p INTEGER, d INTEGER, PRIMARY KEY(側, i, d)) WITHOUT ROWID;
INSERT INTO 祖先 WITH RECURSIVE u(側, i, p, d) AS (
  SELECT 側, i, 親, 1 FROM 部品 WHERE 親 IS NOT NULL
  UNION ALL SELECT u.側, u.i, b.親, u.d + 1 FROM u JOIN 部品 b ON b.側 = u.側 AND b.i = u.p WHERE b.親 IS NOT NULL)
SELECT * FROM u;
-- 囲み: いちばん近い、地の色か枠を持つ祖先
CREATE TABLE 囲み(側 INTEGER, i INTEGER, b INTEGER, d INTEGER, PRIMARY KEY(側, i)) WITHOUT ROWID;
INSERT INTO 囲み SELECT p.側, p.i, a.p, a.d FROM 部品 p LEFT JOIN 祖先 a ON a.側 = p.側 AND a.i = p.i
  AND a.d = (SELECT min(c.d) FROM 祖先 c JOIN 部品 q ON q.側 = c.側 AND q.i = c.p WHERE c.側 = p.側 AND c.i = p.i AND q.箱);
CREATE INDEX 囲みの中 ON 囲み(側, b);
-- 前の部品の囲みを、後の番号で表す。囲みの組がないときは -1
CREATE TABLE 前の囲み AS SELECT c.i, CASE WHEN c.b IS NULL THEN NULL ELSE ifnull(g.j, -1) END AS b FROM 囲み c LEFT JOIN 組 g ON g.i = c.b WHERE c.側 = 0;
CREATE INDEX 前の囲みの番号 ON 前の囲み(i);
-- 後の部品のうち、増えたか、位置か大きさが変わった物
CREATE TABLE 動いた(k INTEGER PRIMARY KEY);
INSERT INTO 動いた SELECT b.i FROM 部品 b LEFT JOIN 組 g ON g.j = b.i LEFT JOIN 部品 a ON a.側 = 0 AND a.i = g.i
  WHERE b.側 = 1 AND (g.j IS NULL OR abs(a.x - b.x) >= 1 OR abs(a.y - b.y) >= 1 OR abs(a.w - b.w) >= 1 OR abs(a.h - b.h) >= 1);
CREATE TABLE 単独 AS SELECT s.i, s.j FROM 大きさだけ s JOIN 囲み c ON c.側 = 1 AND c.i = s.j JOIN 前の囲み f ON f.i = s.i
  WHERE NOT s.大きさあり AND f.b IS c.b
  -- 囲みまでの祖先。地の色も枠もない祖先の大きさは、中の文字につられて変わるので、位置だけを見る
  AND NOT EXISTS(SELECT 1 FROM 祖先 u JOIN 部品 p ON p.側 = 1 AND p.i = u.p LEFT JOIN 組 g ON g.j = u.p LEFT JOIN 部品 q ON q.側 = 0 AND q.i = g.i
    WHERE u.側 = 1 AND u.i = s.j AND (c.d IS NULL OR u.d <= c.d)
      AND (g.j IS NULL OR abs(q.x - p.x) >= 1 OR abs(q.y - p.y) >= 1 OR (p.箱 AND (abs(q.w - p.w) >= 1 OR abs(q.h - p.h) >= 1))))
  -- 同じ囲みの中で消えた部品
  AND NOT EXISTS(SELECT 1 FROM 前の囲み x WHERE x.b IS c.b AND x.i NOT IN (SELECT i FROM 組))
  -- 同じ囲みの中の、祖先でも子孫でもない部品の増減と動き
  AND NOT EXISTS(SELECT 1 FROM 動いた m JOIN 囲み k ON k.側 = 1 AND k.i = m.k WHERE m.k <> s.j AND k.b IS c.b
    AND NOT EXISTS(SELECT 1 FROM 祖先 u WHERE u.側 = 1 AND u.i = m.k AND u.p = s.j)
    AND NOT EXISTS(SELECT 1 FROM 祖先 u WHERE u.側 = 1 AND u.i = s.j AND u.p = m.k));
CREATE TABLE 位置 AS
  SELECT s.j, 1 AS n, '左の位置' AS 項目, a.丸左 AS 前, b.丸左 AS 後 FROM 単独 s JOIN 部品 a ON a.側 = 0 AND a.i = s.i JOIN 部品 b ON b.側 = 1 AND b.i = s.j WHERE abs(a.x - b.x) >= 1
  UNION ALL SELECT s.j, 2, '上の位置', a.丸上, b.丸上 FROM 単独 s JOIN 部品 a ON a.側 = 0 AND a.i = s.i JOIN 部品 b ON b.側 = 1 AND b.i = s.j WHERE abs(a.y - b.y) >= 1;

-- 一覧に入れる部品。区分、順1、順2 は、画面の上と左が同じ部品の順
CREATE TABLE 見つけた(区分 INTEGER, 順1 INTEGER, 順2 INTEGER, 種類 TEXT, i INTEGER, j INTEGER);
INSERT INTO 見つけた SELECT 1, g.回, g.i, '変わった', g.i, g.j FROM 組 g WHERE g.j IN (SELECT j FROM 値変わり);
INSERT INTO 見つけた SELECT 2, p.i, 0, '増えた', NULL, p.i FROM 部品 p WHERE p.側 = 1 AND p.i NOT IN (SELECT j FROM 組) AND (p.親 IS NULL OR p.親 IN (SELECT j FROM 組));
INSERT INTO 見つけた SELECT 3, p.i, 0, '消えた', p.i, NULL FROM 部品 p WHERE p.側 = 0 AND p.i NOT IN (SELECT i FROM 組) AND (p.親 IS NULL OR p.親 IN (SELECT i FROM 組));
INSERT INTO 見つけた SELECT 4, -s.j, 0, '変わった', s.i, s.j FROM 大きさだけ s WHERE s.j IN (SELECT j FROM 理由なし) OR s.j IN (SELECT j FROM 単独);

-- 画面の上から、左からの順。種類、部品の種類、変更(変更がなければ道筋の末尾の数字を除いた字)が同じ部品は、1 行にまとめる
CREATE TABLE 並び AS SELECT row_number() OVER (ORDER BY p.y, p.x, f.区分, f.順1, f.順2) AS 順, f.種類, f.i, f.j, p.種類 AS 部品の種類, p.道筋,
    (SELECT json_group_array(json_array(項目, 前, 後) ORDER BY 組順, n) FROM (
      SELECT 1 AS 組順, n, 項目, 前, 後 FROM 大きさ WHERE j = f.j UNION ALL SELECT 2, n, 項目, 前, 後 FROM 違う値 WHERE j = f.j UNION ALL SELECT 3, n, 項目, 前, 後 FROM 位置 WHERE j = f.j)) AS 変更
  FROM 見つけた f JOIN 部品 p ON p.側 = (f.j IS NOT NULL) AND p.i = ifnull(f.j, f.i);
CREATE TABLE まとめ AS SELECT min(順) AS 順, 種類, 変更, json_group_array(json_array(i, j) ORDER BY 順) AS 場所
  FROM 並び GROUP BY 種類, 部品の種類, 変更, CASE WHEN 変更 = '[]' THEN rtrim(道筋, '0123456789') ELSE '' END;

CREATE VIEW 出す物(名前, 中身) AS SELECT '答え', json_object(
  '組', json((SELECT json_group_array(json_array(i, j) ORDER BY 回, i) FROM 組)),
  '一覧', json((SELECT json_group_array(json_object('種類', 種類, '変更', json(変更), '場所', json(場所)) ORDER BY 順) FROM まとめ)),
  'つられ', json((SELECT json_group_array(j ORDER BY j) FROM 大きさだけ WHERE j NOT IN (SELECT j FROM 理由なし) AND j NOT IN (SELECT j FROM 単独))));
