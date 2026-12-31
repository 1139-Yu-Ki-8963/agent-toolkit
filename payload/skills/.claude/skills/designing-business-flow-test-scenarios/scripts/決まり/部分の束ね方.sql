-- 部分の JSON の全部を 1 つのシナリオの JSON に束ねられるかを決める。入力の定義・確定した置き場・数えた流れの欠け、仮に決めた点の key の重なり、シナリオの名前の重なり、仮に決めた点と覆うべきものに無い key、覆えないのに足りない箇所の行がない網羅の行を見る。write-scenarios-json.js が、束ねる前に呼ぶ
-- 入力(すべて中身): 部分=部分の JSON の配列(引数の順)、前=前の回の JSON(ないときは null)
-- 問題 は 1 行(終了 1)。欠けがあるときは欠けの文、ないときは、外れの全部を「 / 」でつないだ文
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('部分'), ('前'));
CREATE TABLE 部 AS SELECT e.key AS p, e.value AS j FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '部分';
CREATE TABLE 前 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '前';
-- 欄ごとに、最初にその欄を持つ部分の値
CREATE TABLE 一つ AS SELECT n.value AS k, json_type(x.j, '$."' || n.value || '"') AS t, x.j ->> ('$."' || n.value || '"') AS v
  FROM json_each('["入力の定義","確定した置き場","数えた流れ"]') n LEFT JOIN 部 x ON x.p = (SELECT min(p) FROM 部 WHERE json_type(j, '$."' || n.value || '"') IS NOT NULL);
-- 配列の欄の行を、部分の順に連ねる
CREATE TABLE 行 AS SELECT n.value AS k, row_number() OVER (PARTITION BY n.value ORDER BY 部.p, e.key) AS o, e.value AS r
  FROM json_each('["仮に決めた点","シナリオ","覆うべきもの","足りない箇所"]') n, 部, json_each(CASE json_type(部.j, '$."' || n.value || '"') WHEN 'array' THEN 部.j -> ('$."' || n.value || '"') ELSE '[]' END) e;
CREATE TABLE 仮 AS SELECT o, r -> '$.key' AS 鍵, EXISTS (SELECT 1 FROM 行 y WHERE y.k = '仮に決めた点' AND y.o < x.o AND y.r -> '$.key' IS x.r -> '$.key') AS 重 FROM 行 x WHERE k = '仮に決めた点';
-- シナリオの ID は、前の回の同じ名前のシナリオの ID。なければ、これまでの最大の番号の次から、部分の順に振る
CREATE TABLE 前のシナリオ AS SELECT e.key AS o, e.value -> '$.名前' AS 名, e.value ->> '$.ID' AS id, CAST(全部の語('\d+$', e.value ->> '$.ID') ->> 0 AS INTEGER) AS n FROM 前, json_each(CASE json_type(j, '$.シナリオ') WHEN 'array' THEN j -> '$.シナリオ' ELSE '[]' END) e;
CREATE TABLE 筋0 AS SELECT o, r, r -> '$.名前' AS 名, (SELECT id FROM 前のシナリオ q WHERE q.名 IS x.r -> '$.名前' ORDER BY q.o DESC LIMIT 1) AS 古 FROM 行 x WHERE k = 'シナリオ' AND NOT EXISTS (SELECT 1 FROM 行 y WHERE y.k = 'シナリオ' AND y.o < x.o AND y.r -> '$.名前' IS x.r -> '$.名前');
CREATE TABLE 筋 AS SELECT o, r, 名, ifnull(古, 'SC-' || printf('%03d', (SELECT max(ifnull(j ->> '$.節.今回の状態.これまでに振った最大の番号.SC', 0), ifnull((SELECT max(n) FROM 前のシナリオ), 0)) FROM 前) + sum(古 IS NULL) OVER (ORDER BY o))) AS id FROM 筋0;
-- 覆うべきものの key が指す行(同じ key は後の行、同じ種類と名前は先の行)
CREATE TABLE 覆 AS SELECT o, r -> '$.key' AS 鍵, 表示(r -> '$.種類') || ': ' || 表示(r -> '$.確かめるべきもの') AS 名 FROM 行 WHERE k = '覆うべきもの';
CREATE VIEW 指す(鍵, 名) AS SELECT 鍵, 名 FROM 覆 x WHERE o = (SELECT max(o) FROM 覆 y WHERE y.鍵 IS x.鍵);
CREATE TABLE 覆う AS SELECT 筋.o, e.key AS i, 筋.id, json_quote(e.value) AS 鍵, e.value AS 字 FROM 筋, json_each(CASE json_type(筋.r, '$.覆う') WHEN 'array' THEN 筋.r -> '$.覆う' ELSE '[]' END) e;
CREATE TABLE 足 AS SELECT o, r -> '$.対象' AS 鍵, 表示(r -> '$.対象') AS 字 FROM 行 WHERE k = '足りない箇所';

CREATE TABLE 外れ(段, a, b, 文);
INSERT INTO 外れ SELECT 1, o, 0, '仮に決めた点: key が重複している: ' || 表示(鍵) FROM 仮 WHERE 重;
INSERT INTO 外れ SELECT 2, o, 0, 'シナリオ: 名前が重複している: ' || 表示(r -> '$.名前') FROM 行 WHERE k = 'シナリオ' AND o NOT IN (SELECT o FROM 筋0)
  UNION ALL SELECT 2, 筋.o, e.key, 'シナリオ ' || 表示(筋.名) || ': 仮に決めた点に無い key: ' || e.value FROM 筋, json_each(CASE json_type(筋.r, '$.仮') WHEN 'array' THEN 筋.r -> '$.仮' ELSE '[]' END) e WHERE json_quote(e.value) NOT IN (SELECT 鍵 FROM 仮 WHERE 鍵 IS NOT NULL);
INSERT INTO 外れ SELECT 3, o, i, 'シナリオ ' || id || ': 覆うべきものに無い key: ' || 字 FROM 覆う WHERE 鍵 NOT IN (SELECT 鍵 FROM 指す WHERE 鍵 IS NOT NULL);
INSERT INTO 外れ SELECT 4, o, 0, '足りない箇所: 対象が覆うべきものに無い key: ' || 字 FROM 足 WHERE 鍵 IS NULL OR 鍵 NOT IN (SELECT 鍵 FROM 指す WHERE 鍵 IS NOT NULL);
INSERT INTO 外れ SELECT 5, min(o), 0, '網羅: 覆えないのに足りない箇所の行がない: ' || 名 FROM 覆 x GROUP BY 名
  HAVING NOT EXISTS (SELECT 1 FROM 覆う c JOIN 指す s ON s.鍵 = c.鍵 WHERE s.名 = x.名)
    AND NOT EXISTS (SELECT 1 FROM 足 f JOIN 指す s ON s.鍵 = f.鍵 WHERE s.名 = x.名)
    AND NOT EXISTS (SELECT 1 FROM 前, json_each(CASE json_type(j, '$.節.足りない箇所') WHEN 'array' THEN j -> '$.節.足りない箇所' ELSE '[]' END) e WHERE e.value ->> '$.名前' = x.名);
CREATE VIEW 欠け AS SELECT 1 FROM 一つ WHERE t IS NULL OR t IN ('null', 'false') OR t IN ('integer', 'real') AND v = 0 OR t = 'text' AND v = '' OR k = '確定した置き場' AND t = 'array' AND json_array_length(v) = 0;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '部分の JSON', '部分の JSON に、入力の定義、確定した置き場、数えた流れのどれかが無い', '部分の JSON を束ねる step をもう一度実行してから、もう一度実行する', 1 WHERE EXISTS (SELECT 1 FROM 欠け)
  UNION ALL SELECT '部分の JSON', '部分の JSON に ' || count(*) || ' 件の外れがある(' || group_concat(文, ' / ' ORDER BY 段, a, b) || ')', '部分の JSON を直してから、もう一度実行する。何も書いていない', 1 FROM 外れ WHERE NOT EXISTS (SELECT 1 FROM 欠け) HAVING count(*) > 0;
