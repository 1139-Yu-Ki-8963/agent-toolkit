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
