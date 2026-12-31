-- 組ごとの基準の線を決める。measure-screens.mjs の decideLines が judgeSync で動かす。入力: 組 {合格: 線に乗るとみなす px, 一覧: [{箱, 容器, 名, 親の列, 行の数, 前, 設, 位}]}
--   名と親の列は組の名前の番号。前 は、位置ごとの前の一覧の線(なければ null)。設 は DESIGN.md の線(なければ null)。位 は位置ごとの {鍵, 左, 行: [[線に乗れる位置]], 値: [{値, 画面}]}
-- 2 つ以上の step が使う理由: 引数の違い
-- 線は、同じ容器の親の列の左端の線、前の一覧の線、DESIGN.md の線、隣の容器と共有する線、半分を超える項目が乗る線の順に決める。どれもなければ決まらない
-- 1 回目は、隣の容器の線を使わずに全部の組を決め、2 回目に、1 回目の線を隣の容器の線として使う。出す物の 線 は 2 回目の結果
CREATE TABLE 要る入力 AS SELECT '組' AS 名前;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '', '', '', 0 WHERE 0;
CREATE TABLE 合格の幅 AS SELECT 中身 ->> '$.合格' AS px FROM ファイル WHERE 名前 = '組';
CREATE TABLE 組 AS SELECT CAST(e.key AS INTEGER) AS g, e.value ->> '$.箱' AS 箱, e.value ->> '$.容器' AS 容器, e.value ->> '$.名' AS 名,
    e.value ->> '$.親の列' AS 親の列, e.value ->> '$.行の数' AS 行の数, e.value ->> '$.設' AS 設, e.value -> '$.前' AS 前, e.value -> '$.位' AS 位
  FROM ファイル f, json_each(f.中身, '$.一覧') e WHERE f.名前 = '組';
CREATE INDEX 組の番号 ON 組(g);
CREATE TABLE 位置 AS SELECT z.g, CAST(e.key AS INTEGER) AS p, e.value ->> '$.鍵' AS 鍵, e.value ->> '$.左' AS 左, e.value -> '$.行' AS 行, e.value -> '$.値' AS 値の一覧 FROM 組 z, json_each(z.位) e;
CREATE INDEX 位置の番号 ON 位置(g, p);
CREATE TABLE 値の組 AS SELECT z.g, z.p, CAST(e.key AS INTEGER) AS v, e.value ->> '$.値' AS 値, e.value ->> '$.画面' AS 画面 FROM 位置 z, json_each(z.値の一覧) e;
-- 行ごとの、線に乗れる位置。k が 0 は行の始まり(中身の端)
CREATE TABLE 端(g INTEGER, p INTEGER, x REAL, r INTEGER, k INTEGER, PRIMARY KEY(g, p, x, r, k)) WITHOUT ROWID;
INSERT INTO 端 SELECT z.g, z.p, a.value, CAST(r.key AS INTEGER), CAST(a.key AS INTEGER) FROM 位置 z, json_each(z.行) r, json_each(r.value) a;
-- 線に乗る行と、線からの離れ。索引の範囲は広めに取り、合否は差で決める
CREATE TABLE 乗り(g INTEGER, p INTEGER, v INTEGER, n INTEGER, 離れ REAL, 始まり INTEGER, PRIMARY KEY(g, p, v, n)) WITHOUT ROWID;
INSERT INTO 乗り SELECT z.g, z.p, z.v, row_number() OVER (PARTITION BY z.g, z.p, z.v ORDER BY a.r), min(abs(a.x - z.値)), max(a.k = 0 AND abs(a.x - z.値) <= k.px)
  FROM 合格の幅 k CROSS JOIN 値の組 z CROSS JOIN 端 a
  WHERE a.g = z.g AND a.p = z.p AND a.x BETWEEN z.値 - k.px - 0.001 AND z.値 + k.px + 0.001 AND abs(a.x - z.値) <= k.px
  GROUP BY z.g, z.p, z.v, a.r;
-- 離れの和は、行の順に 1 つずつ足す(SUM は誤差を補正するので、同じ数の線の順が変わる)
CREATE TABLE 和 AS
  WITH RECURSIVE s(g, p, v, n, 離れ) AS (
    SELECT g, p, v, 0, 0.0 FROM 値の組
    UNION ALL
    SELECT s.g, s.p, s.v, h.n, s.離れ + h.離れ FROM s JOIN 乗り h ON h.g = s.g AND h.p = s.p AND h.v = s.v AND h.n = s.n + 1)
  SELECT g, p, v, max(n) AS 数, 離れ FROM s GROUP BY g, p, v;
CREATE INDEX 和の番号 ON 和(g, p, v);
CREATE TABLE 始 AS SELECT g, p, v, sum(始まり) AS 始 FROM 乗り GROUP BY g, p, v;
CREATE INDEX 始の番号 ON 始(g, p, v);
CREATE TABLE 線の数 AS SELECT z.g, z.p, z.v, w.数, h.始, w.離れ, z.画面, z.値 FROM 値の組 z JOIN 和 w USING (g, p, v) JOIN 始 h USING (g, p, v);
CREATE TABLE 並び AS SELECT g, p, v, 数, 画面, 値, row_number() OVER (PARTITION BY g, p ORDER BY 数 DESC, 始 DESC, 離れ, 値) AS n FROM 線の数;
CREATE UNIQUE INDEX 並びの順 ON 並び(g, p, n);
-- 上から順に、残した線のどれとも合格の幅より離れた線を残す。近い組を先に引き、先の線と近い線だけを順に調べて、落とした順の番号を持つ
CREATE TABLE 値の順 AS SELECT g, p, n, 値 FROM 並び;
CREATE INDEX 値の順の値 ON 値の順(g, p, 値);
CREATE TABLE 近い(g INTEGER, p INTEGER, n INTEGER, 先 INTEGER, PRIMARY KEY(g, p, n, 先)) WITHOUT ROWID;
INSERT INTO 近い SELECT x.g, x.p, x.n, o.n FROM 合格の幅 k CROSS JOIN 値の順 x CROSS JOIN 値の順 o
  WHERE o.g = x.g AND o.p = x.p AND o.値 BETWEEN x.値 - k.px - 0.001 AND x.値 + k.px + 0.001 AND abs(o.値 - x.値) <= k.px AND o.n < x.n;
CREATE TABLE 争い AS SELECT g, p, n, row_number() OVER (PARTITION BY g, p ORDER BY n) AS 番 FROM (SELECT DISTINCT g, p, n FROM 近い);
CREATE UNIQUE INDEX 争いの順 ON 争い(g, p, 番);
CREATE TABLE 落ち AS
  WITH RECURSIVE 進み(g, p, 番, n, 落とした, 落) AS (
    SELECT g, p, 0, 0, ',', 0 FROM (SELECT DISTINCT g, p FROM 争い)
    UNION ALL
    SELECT s.g, s.p, x.番, x.n,
        iif(EXISTS(SELECT 1 FROM 近い o WHERE o.g = x.g AND o.p = x.p AND o.n = x.n AND instr(s.落とした, ',' || o.先 || ',') = 0), s.落とした || x.n || ',', s.落とした),
        EXISTS(SELECT 1 FROM 近い o WHERE o.g = x.g AND o.p = x.p AND o.n = x.n AND instr(s.落とした, ',' || o.先 || ',') = 0)
      FROM 進み s JOIN 争い x ON x.g = s.g AND x.p = s.p AND x.番 = s.番 + 1)
  SELECT g, p, n FROM 進み WHERE 落;
CREATE UNIQUE INDEX 落ちの番号 ON 落ち(g, p, n);
CREATE TABLE 線 AS SELECT g, p, n, v, 数, 画面 FROM 並び x WHERE NOT EXISTS(SELECT 1 FROM 落ち o WHERE o.g = x.g AND o.p = x.p AND o.n = x.n);
CREATE INDEX 線の順 ON 線(g, p, n);
-- 乗る項目が最も多い線を持つ位置。同じ数のときは、先の位置
CREATE TABLE 選び AS SELECT g, p, 数 AS 最大 FROM (SELECT g, p, 数, row_number() OVER (PARTITION BY g ORDER BY 数 DESC, p) AS 順 FROM 線 WHERE n = 1) WHERE 順 = 1;
CREATE INDEX 選びの番号 ON 選び(g);
CREATE TABLE 前の線 AS SELECT g, p, 有, 左, 画面 FROM (SELECT z.g, CAST(e.key AS INTEGER) AS p, e.value ->> '$.有' AS 有, e.value ->> '$.左' AS 左, e.value ->> '$.画面' AS 画面,
    row_number() OVER (PARTITION BY z.g ORDER BY CAST(e.key AS INTEGER)) AS 順 FROM 組 z, json_each(z.前) e WHERE e.type = 'object') WHERE 順 = 1;
CREATE INDEX 前の番号 ON 前の線(g);
-- 隣の容器と共有する線を使わないときの決め方。種: 前、設、過半、なし。画面 は線の画面の上の位置(なしは NULL)
CREATE TABLE 一回目の元 AS
  SELECT z.g, CASE WHEN f.g IS NOT NULL THEN '前' WHEN z.設 IS NOT NULL THEN '設' WHEN t.数 * 2 > z.行の数 THEN '過半' ELSE 'なし' END AS 種, s.p, t.v, t.数,
    CASE WHEN f.g IS NOT NULL THEN f.有 WHEN z.設 IS NOT NULL THEN z.設 ->> '$.有' ELSE t.数 * 2 > z.行の数 END AS 有,
    CASE WHEN f.g IS NOT NULL THEN f.左 WHEN z.設 IS NOT NULL THEN z.設 ->> '$.左' ELSE x.左 END AS 左,
    CASE WHEN f.g IS NOT NULL THEN f.画面 WHEN z.設 IS NOT NULL THEN z.設 ->> '$.画面' ELSE t.画面 END AS 画面,
    CASE WHEN f.g IS NOT NULL THEN (SELECT 鍵 FROM 位置 y WHERE y.g = z.g AND y.p = f.p) WHEN z.設 IS NOT NULL THEN z.設 ->> '$.鍵' ELSE x.鍵 END AS 鍵,
    f.p AS 前
  FROM 組 z JOIN 選び s ON s.g = z.g JOIN 線 t ON t.g = s.g AND t.p = s.p AND t.n = 1 JOIN 位置 x ON x.g = s.g AND x.p = s.p LEFT JOIN 前の線 f ON f.g = z.g;
CREATE INDEX 一回目の元の番号 ON 一回目の元(g);
-- 親の列がある組は、同じ容器の先の親の列の組が左端で決まっていれば、その最後の線を使う
CREATE TABLE 親一 AS SELECT c.g, (SELECT max(o.g) FROM 組 o JOIN 一回目の元 d ON d.g = o.g WHERE o.箱 = c.箱 AND o.g < c.g AND o.名 = c.親の列 AND d.有 AND d.左) AS 親
  FROM 組 c WHERE c.親の列 IS NOT NULL;
CREATE INDEX 親一の番号 ON 親一(g);
CREATE TABLE 隣 AS
  SELECT d.鍵, z.容器, d.画面 FROM 一回目の元 d JOIN 組 z ON z.g = d.g LEFT JOIN 親一 p ON p.g = d.g WHERE p.親 IS NULL AND d.有
  UNION ALL
  SELECT (SELECT 鍵 FROM 位置 y WHERE y.g = p.g AND y.p = 0), z.容器, d.画面 FROM 親一 p JOIN 一回目の元 d ON d.g = p.親 JOIN 組 z ON z.g = p.g;
CREATE INDEX 隣の鍵 ON 隣(鍵);
-- 2 回目。最も多い数に並ぶ線(2 件以上)のうち、隣の容器の線と合う最初の線を、半分を超える線より先に使う
CREATE TABLE 共有 AS SELECT g, v, 数 FROM (
  SELECT t.g, t.v, t.数, row_number() OVER (PARTITION BY t.g ORDER BY t.n) AS 順
    FROM 選び s JOIN 線 t ON t.g = s.g AND t.p = s.p AND t.数 = s.最大 AND t.数 >= 2
      JOIN 位置 x ON x.g = s.g AND x.p = s.p JOIN 組 z ON z.g = s.g, 合格の幅 k
    WHERE EXISTS(SELECT 1 FROM 隣 v WHERE v.鍵 = x.鍵 AND abs(v.画面 - t.画面) <= k.px AND v.容器 <> z.容器)) WHERE 順 = 1;
CREATE INDEX 共有の番号 ON 共有(g);
CREATE TABLE 二回目の元 AS SELECT d.g, iif(d.種 IN ('過半', 'なし') AND k.g IS NOT NULL, '隣', d.種) AS 種, d.p, iif(d.種 IN ('過半', 'なし'), ifnull(k.v, d.v), d.v) AS v,
    iif(d.種 IN ('過半', 'なし'), ifnull(k.数, d.数), d.数) AS 数, d.有 OR (d.種 = 'なし' AND k.g IS NOT NULL) AS 有, d.左, d.前
  FROM 一回目の元 d LEFT JOIN 共有 k ON k.g = d.g;
CREATE INDEX 二回目の元の番号 ON 二回目の元(g);
CREATE TABLE 親二 AS SELECT c.g, (SELECT max(o.g) FROM 組 o JOIN 二回目の元 d ON d.g = o.g WHERE o.箱 = c.箱 AND o.g < c.g AND o.名 = c.親の列 AND d.有 AND d.左) AS 親
  FROM 組 c WHERE c.親の列 IS NOT NULL;
CREATE INDEX 親二の番号 ON 親二(g);
CREATE VIEW 出す物(名前, 中身) AS SELECT '線', json_group_array(json(o) ORDER BY g) FROM (
  SELECT d.g, CASE WHEN p.親 IS NOT NULL THEN json_object('親', p.親)
      WHEN d.種 = '前' THEN json_object('前', d.前)
      WHEN d.種 = '設' THEN json_object('設', 1)
      WHEN d.種 = 'なし' THEN json_object('p', d.p, '候', json((SELECT json_group_array(json_array(v, 数) ORDER BY n) FROM (SELECT v, 数, n FROM 線 t WHERE t.g = d.g AND t.p = d.p AND t.数 >= 2 ORDER BY n LIMIT 3))))
      ELSE json_object('p', d.p, 'v', d.v, '数', d.数, '隣', d.種 = '隣') END AS o
    FROM 二回目の元 d LEFT JOIN 親二 p ON p.g = d.g);
