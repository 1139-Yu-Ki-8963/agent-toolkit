-- 部分の JSON の全部を 1 つのテストケースの JSON に束ねられるかを決める。欄と節の名前、部分どうしの衝突、指摘の key と same、指摘への参照、シナリオの業務との食い違い、前の回の番号との食い違いを見る。write-test-cases-json.js が、束ねる前に呼ぶ
-- 入力(中身): 部分=[{名, 道, 中身}] の配列(読めない部分の中身は null)、前=前の回の JSON(ないときは null)、シナリオ=シナリオのファイルの中身(ないときは null)、シナリオの誤り=シナリオのファイルを読めない文(ないときは null)。入力(値): 先の外れ=呼ぶ側が先に出す、読めない文と前の回の形の外れの件数
-- 問題 は、外れごとに 1 行(終了 1。元の文の順)。先の外れが 1 件以上あるときと、オブジェクトでない部分があるときは、オブジェクトでない部分の行だけを返す
CREATE TABLE 要る入力 AS SELECT column1 AS 名前 FROM (VALUES ('部分'), ('前'), ('シナリオ'), ('シナリオの誤り'), ('先の外れ'));
CREATE TABLE 名前の列 AS SELECT t.key AS 種, e.key AS k, e.value AS 名 FROM json_each('{"欄":["工程","テストベース","確かめる範囲","テスト環境","シナリオのファイル","テストケース","節"],"1 つの欄":["工程","確かめる範囲","テスト環境","シナリオのファイル"],
  "節":["今回の状態","網羅","トレーサビリティ","テスト技法の選定","仮に決めた点","足りない箇所","テストしない範囲","読んだ範囲","見出しの分け方","テストベースへの指摘"],"ケース":["ID","対象","テスト観点","確かめること","テスト技法","前提条件","先に行うテストケース","準備","手順","結果"],
  "指摘":["種類","場所","ファイル","行","問題","直し方の案","確かめる相手","影響"]}') t, json_each(t.value) e;
CREATE TABLE 渡 AS SELECT e.key AS p, e.value ->> '$.名' AS 名, e.value ->> '$.道' AS 道, e.value -> '$.中身' AS j FROM ファイル f, json_each(f.中身) e WHERE f.名前 = '部分';
CREATE TABLE 部 AS SELECT p, 名, j FROM 渡 WHERE json_type(j) = 'object';
-- 値 は、文字列も引用符を持つ JSON の字
CREATE TABLE 欄 AS SELECT p, 部.名, row_number() OVER (PARTITION BY p ORDER BY e.id) AS o, e.key AS k, e.type AS 型, 部.j -> e.fullkey AS v FROM 部, json_each(部.j) e;
CREATE TABLE 節 AS SELECT p, 欄.名, row_number() OVER (PARTITION BY p ORDER BY e.id) AS o, e.key AS k, e.type AS 型, 欄.v -> e.fullkey AS v FROM 欄, json_each(CASE 型 WHEN 'object' THEN v ELSE '{}' END) e WHERE k = '節';
CREATE TABLE 節の中 AS SELECT p, 節.名, 節.o, 節.k AS 節, row_number() OVER (PARTITION BY p, 節.k ORDER BY e.id) AS o2, e.key AS k, e.type AS 型, 節.v -> e.fullkey AS v FROM 節, json_each(CASE 節.型 WHEN 'object' THEN 節.v ELSE '{}' END) e WHERE 節.k IN ('今回の状態', '読んだ範囲');

CREATE TABLE 外れ(段, a, b, c, d, 文);
-- 段 0 は、オブジェクトでない部分。読めない部分(中身が null)は、呼ぶ側が先に文を出す
INSERT INTO 外れ SELECT 0, p, 0, 0, 0, '部分の JSON ' || 道 || ' がオブジェクトでない' FROM 渡 WHERE json_type(j) NOT IN ('object', 'null');
INSERT INTO 外れ SELECT 1, p, 1, o, 0, 名 || ': 決まった欄の外の欄: ' || k FROM 欄 WHERE k NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '欄');
-- 1 つの値だけを持つ欄。先の部分の値と違うときは、先の値と同じ値を最後に書いた部分の名前を出す
CREATE TABLE 一つ AS SELECT '' AS 前置き, 欄.p, 欄.名, n.k AS o, 欄.k, 鍵(json_object('v', json(欄.v)), 'v', '') AS 比, 0 AS 必ず違う FROM 欄 JOIN 名前の列 n ON n.種 = '1 つの欄' AND n.名 = 欄.k
  UNION ALL SELECT '節.今回の状態.', p, 名, o, k, 鍵(json_object('v', json(v)), 'v', ''), 型 IN ('object', 'array') FROM 節の中 WHERE 節 = '今回の状態' AND k = '調べた候補';
CREATE VIEW 一つの初め AS SELECT * FROM 一つ x WHERE p = (SELECT min(p) FROM 一つ y WHERE y.k = x.k);
INSERT INTO 外れ SELECT 1, x.p, CASE x.前置き WHEN '' THEN 2 ELSE 5 END, x.o, 1000, x.前置き || x.k || ' が衝突している: ' || (SELECT y.名 FROM 一つ y WHERE y.k = x.k AND y.p < x.p AND (y.p = f.p OR y.比 = f.比 AND NOT y.必ず違う) ORDER BY y.p DESC LIMIT 1) || ' と ' || x.名 || ' が、違う値を持つ'
  FROM 一つ x JOIN 一つの初め f ON f.k = x.k WHERE x.p > f.p AND (x.比 <> f.比 OR x.必ず違う);
INSERT INTO 外れ SELECT 1, p, CASE k WHEN 'テストベース' THEN 3 ELSE 4 END, 0, 0, 名 || ': ' || k || ' が配列でない' FROM 欄 WHERE k IN ('テストベース', 'テストケース') AND 型 <> 'array';
CREATE TABLE ケース AS SELECT row_number() OVER (ORDER BY p, e.key) - 1 AS i, p, 欄.名, e.type AS 型, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS tc FROM 欄, json_each(CASE 欄.型 WHEN 'array' THEN v ELSE '[]' END) e WHERE k = 'テストケース';
INSERT INTO 外れ SELECT 1, p, 4, i, 0, 名 || ': テストケース ' || 表示(tc -> '$.ID') || ' の 識別 と シナリオの識別 は、スクリプトが作る欄で、部分の JSON に書いてはいけない' FROM ケース WHERE json_type(tc, '$.識別') IS NOT NULL OR json_type(tc, '$.シナリオの識別') IS NOT NULL;
INSERT INTO 外れ SELECT 1, p, 5, 0, 0, 名 || ': 節 がオブジェクトでない' FROM 欄 WHERE k = '節' AND 型 <> 'object';
INSERT INTO 外れ SELECT 1, p, 5, o, 0, 名 || CASE WHEN k NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '節') THEN ': 節に決まった節の外の節: ' || k WHEN k IN ('今回の状態', '読んだ範囲') THEN ': 節.' || k || ' がオブジェクトでない' ELSE ': 節.' || k || ' が配列でない' END
  FROM 節 WHERE k NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '節') OR 型 <> CASE WHEN k IN ('今回の状態', '読んだ範囲') THEN 'object' ELSE 'array' END;
INSERT INTO 外れ SELECT 1, p, 5, o, o2, 名 || ': 節.今回の状態.' || k || ' は、スクリプトが作る欄で、部分の JSON に書いてはいけない(書いてよいのは 調べた候補 だけ)' FROM 節の中 WHERE 節 = '今回の状態' AND k <> '調べた候補'
  UNION ALL SELECT 1, p, 5, o, o2, 名 || ': 節.読んだ範囲.' || k || CASE WHEN k NOT IN ('ファイル', '候補') THEN ' は、決まった欄の外の欄' ELSE ' が配列でない' END FROM 節の中 WHERE 節 = '読んだ範囲' AND (k NOT IN ('ファイル', '候補') OR 型 <> 'array');

-- 指摘の行。key は「新-<番号>」、same は、前の回の指摘の番号か 0
CREATE TABLE 前 AS SELECT 中身 AS j, json_type(中身) = 'object' AS ある FROM ファイル WHERE 名前 = '前';
CREATE TABLE 前の指摘 AS SELECT e.value ->> '$.番号' AS n FROM 前, json_each(j, '$.節.テストベースへの指摘') e;
CREATE TABLE 指 AS SELECT row_number() OVER (ORDER BY p, e.key) AS i, 名 || ': 節.テストベースへの指摘[' || e.key || ']' AS 所, e.type AS 型, CASE e.type WHEN 'object' THEN e.value ELSE '{}' END AS r FROM 節, json_each(CASE 節.型 WHEN 'array' THEN v ELSE '[]' END) e WHERE k = 'テストベースへの指摘';
CREATE TABLE 指の鍵 AS SELECT i, 所, r, r ->> '$.key' AS 鍵, CAST(substr(r ->> '$.key', 3) AS INTEGER) AS 番, CASE WHEN json_type(r, '$.same') IN ('integer', 'real') AND 整数か(r ->> '$.same') AND r ->> '$.same' >= 0 THEN r ->> '$.same' END AS same
  FROM 指 WHERE json_type(r, '$.key') = 'text' AND regexp('^新-\d+$', r ->> '$.key');
INSERT INTO 外れ SELECT 2, i, 0, 0, 0, 所 || ' がオブジェクトでない' FROM 指 WHERE 型 <> 'object'
  UNION ALL SELECT 2, i, 1, 0, 0, 所 || '.番号 は、スクリプトが振る欄で、部分の JSON に書いてはいけない(key と same を書く)' FROM 指 WHERE json_type(r, '$.番号') IS NOT NULL
  UNION ALL SELECT 2, i, 2, e.id, 0, 所 || '.' || e.key || ': 決まった欄の外の欄' FROM 指, json_each(r) e WHERE e.key NOT IN ('key', 'same', '番号') AND e.key NOT IN (SELECT 名 FROM 名前の列 WHERE 種 = '指摘')
  UNION ALL SELECT 2, i, 3, 0, 0, 所 || '.key が「新-<番号>」の形でない: ' || ifnull(r -> '$.key', 'undefined') FROM 指 WHERE 型 = 'object' AND i NOT IN (SELECT i FROM 指の鍵)
  UNION ALL SELECT 2, i, 4, 0, 0, 所 || '.key が重なる: ' || 鍵 FROM 指の鍵 x WHERE EXISTS (SELECT 1 FROM 指の鍵 y WHERE y.鍵 = x.鍵 AND y.i < x.i)
  UNION ALL SELECT 2, i, 5, 0, 0, 所 || '.same が 0 以上の整数でない: ' || ifnull(r -> '$.same', 'undefined') FROM 指の鍵 WHERE same IS NULL
  UNION ALL SELECT 2, i, 6, 0, 0, 所 || '.same「' || same || '」が、前の回の JSON にない指摘の番号' FROM 指の鍵 WHERE same > 0 AND same NOT IN (SELECT n FROM 前の指摘)
  UNION ALL SELECT 2, i, 7, 0, 0, 所 || '.same「' || same || '」が、ほかの行と重なる(同じ指摘は 1 件に束ねる)' FROM 指の鍵 x WHERE same > 0 AND EXISTS (SELECT 1 FROM 指の鍵 y WHERE y.same = x.same AND y.i < x.i);

-- シナリオの業務。部分が書いた 業務 は、シナリオの業務と同じ値だけを受ける
INSERT INTO 外れ SELECT 3, 0, 0, 0, 0, 中身 ->> '$' FROM ファイル WHERE 名前 = 'シナリオの誤り' AND 中身 <> 'null';
CREATE TABLE 業務 AS SELECT id, 業 FROM (SELECT e.value ->> '$.ID' AS id, e.value ->> '$.業務' AS 業, max(e.key) FROM ファイル f, json_each(CASE json_type(f.中身, '$.シナリオ') WHEN 'array' THEN f.中身 -> '$.シナリオ' ELSE '[]' END) e
  WHERE f.名前 = 'シナリオ' AND e.type = 'object' AND json_type(e.value, '$.ID') = 'text' AND json_type(e.value, '$.業務') = 'text' GROUP BY 1);
INSERT INTO 外れ SELECT 4, i, 0, 0, 0, 'テストケース[' || i || '] がオブジェクトでない' FROM ケース WHERE 型 <> 'object'
  UNION ALL SELECT 4, i, 0, 0, 0, 'テストケース ' || 表示(tc -> '$.ID') || '.業務: 部分の JSON の値「' || 表示(tc -> '$.業務') || '」が、シナリオ ' || id || ' の業務「' || 業 || '」と違う(欄は書かずに、スクリプトに写させる)'
    FROM ケース JOIN 業務 ON json_type(tc, '$.シナリオ') = 'text' AND id = tc ->> '$.シナリオ' WHERE json_type(tc, '$.業務') IS NOT NULL AND (json_type(tc, '$.業務') <> 'text' OR tc ->> '$.業務' <> 業);

-- 束ねたあとの値の中の、指摘への参照。欄「指摘」は値の全体が「新-<番号>」、文の中は「指摘-新-<番号>」
CREATE TABLE 束 AS SELECT 1 AS 組, row_number() OVER (ORDER BY 番, i) AS a, n.k AS b, '節.テストベースへの指摘[' || 鍵 || '].' || n.名 AS 所, n.名 AS k, r -> ('$.' || n.名) AS v FROM 指の鍵 JOIN 名前の列 n ON n.種 = '指摘' WHERE json_type(r, '$.' || n.名) IS NOT NULL
  UNION ALL SELECT 2, i, n.k, 'テストケース ' || 表示(tc -> '$.ID') || '.' || n.名, n.名, tc -> ('$.' || n.名) FROM ケース JOIN 名前の列 n ON n.種 = 'ケース' WHERE json_type(tc, '$.' || n.名) IS NOT NULL
  UNION ALL SELECT 3, n.k, row_number() OVER (PARTITION BY 節.k ORDER BY p, e.key), '節.' || 節.k || '[' || (row_number() OVER (PARTITION BY 節.k ORDER BY p, e.key) - 1) || ']', 節.k, 節.v -> e.fullkey FROM 節 JOIN 名前の列 n ON n.種 = '節' AND n.名 = 節.k, json_each(CASE 節.型 WHEN 'array' THEN 節.v ELSE '[]' END) e WHERE 節.k NOT IN ('今回の状態', '読んだ範囲', 'テストベースへの指摘')
  UNION ALL SELECT 3, 7, (x.k = '候補') * 1000000 + row_number() OVER (PARTITION BY x.k ORDER BY p, e.key), '節.読んだ範囲.' || x.k || '[' || (row_number() OVER (PARTITION BY x.k ORDER BY p, e.key) - 1) || ']', x.k, x.v -> e.fullkey FROM 節の中 x, json_each(CASE x.型 WHEN 'array' THEN x.v ELSE '[]' END) e WHERE x.節 = '読んだ範囲' AND x.k IN ('ファイル', '候補');
CREATE TABLE 参照 AS WITH RECURSIVE 木(組, a, b, 根, id, 所, k, type, atom) AS (
    SELECT 組, a, b, 束.v, t.id, 所, 束.k, t.type, t.atom FROM 束, json_tree(束.v) t WHERE t.parent IS NULL AND instr(束.v, '新-')
    UNION ALL SELECT 組, a, b, 根, t.id, 木.所 || CASE 木.type WHEN 'array' THEN '[' || t.key || ']' ELSE '.' || t.key END, CASE 木.type WHEN 'array' THEN 木.k ELSE t.key END, t.type, t.atom FROM 木 JOIN json_tree(木.根) t ON t.parent = 木.id WHERE 木.type IN ('array', 'object'))
  SELECT 組, a, b, 木.id AS id, m.key AS m, 所, m.value AS s, CASE WHEN substr(m.value, 1, 2) = '新-' THEN m.value ELSE substr(m.value, 4) END AS 鍵 FROM 木, json_each(全部の語(CASE WHEN k = '指摘' AND regexp('^新-\d+$', 木.atom) THEN '^新-\d+$' ELSE '指摘-新-\d+' END, 木.atom)) m WHERE 木.type = 'text';
INSERT INTO 外れ SELECT 5, min(組 * 1e15 + a * 1e9 + b), min(id), m, 0, 所 || ': 部分の JSON の指摘にない参照: ' || s FROM (SELECT * FROM 参照 ORDER BY 組, a, b, id, m) WHERE 鍵 NOT IN (SELECT 鍵 FROM 指の鍵) GROUP BY 所, s;

-- 前の回と比べる。新しい ID と新しい仮の番号は、これまでに振った最大の番号の次から振る
CREATE TABLE 今の番号 AS SELECT i, id, CASE WHEN regexp('^\d+$', 字) THEN CAST(字 AS INTEGER) END AS n FROM (SELECT i, tc ->> '$.ID' AS id, CASE WHEN regexp('^\D+-', tc ->> '$.ID') THEN substr(tc ->> '$.ID', length(全部の語('^\D+-', tc ->> '$.ID') ->> 0) + 1) ELSE tc ->> '$.ID' END AS 字 FROM ケース WHERE json_type(tc, '$.ID') = 'text');
CREATE TABLE 前のケース AS SELECT e.value ->> '$.ID' AS id, CAST(全部の語('\d+$', e.value ->> '$.ID') ->> 0 AS INTEGER) AS n FROM 前, json_each(j, '$.テストケース') e;
CREATE TABLE 前の仮 AS SELECT e.value ->> '$.番号' AS n FROM 前, json_each(j, '$.節.仮に決めた点') e WHERE json_type(e.value, '$.番号') = 'integer';
CREATE TABLE 最大 AS SELECT max(0, ifnull(j ->> '$.節.今回の状態.これまでに振った最大の番号.TC', 0), ifnull((SELECT max(n) FROM 前のケース), 0)) AS tc, max(0, ifnull(j ->> '$.節.今回の状態.これまでに振った最大の番号.仮', 0), ifnull((SELECT max(n) FROM 前の仮), 0)) AS 仮 FROM 前 WHERE ある;
INSERT INTO 外れ SELECT 6, 0, 0, 0, 0, '前の回の JSON の工程「' || 表示(j -> '$.工程') || '」が、今回の工程「' || 表示(v) || '」と違う' FROM 前, 欄 WHERE ある AND 欄.k = '工程' AND 欄.p = (SELECT min(p) FROM 欄 WHERE k = '工程') AND j -> '$.工程' IS NOT v
  UNION ALL SELECT 6, 1, n, i, 0, 'テストケース ' || id || ' は、前の回にない新しい ID なのに、これまでに振った最大の番号 ' || tc || ' 以下(新しい ID は、最大の番号の次から振る。消した番号は使い回さない)' FROM 今の番号, 最大 WHERE id NOT IN (SELECT id FROM 前のケース) AND n <= tc
  UNION ALL SELECT 6, 2, b, 0, 0, '仮-' || (v ->> '$.番号') || ' は、前の回にない新しい番号なのに、これまでに振った最大の番号 ' || 仮 || ' 以下(新しい番号は、最大の番号の次から振る。消した番号は使い回さない)' FROM 束, 最大 WHERE 組 = 3 AND k = '仮に決めた点' AND json_type(v) = 'object' AND json_type(v, '$.番号') = 'integer' AND v ->> '$.番号' NOT IN (SELECT n FROM 前の仮) AND v ->> '$.番号' <= 仮;
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '部分の JSON', 文, NULL, 1 FROM 外れ WHERE 文 IS NOT NULL AND (段 = 0 OR (SELECT 値 FROM 値 WHERE 名前 = '先の外れ') = '0' AND NOT EXISTS (SELECT 1 FROM 外れ WHERE 段 = 0)) ORDER BY 段, a, b, c, d;
