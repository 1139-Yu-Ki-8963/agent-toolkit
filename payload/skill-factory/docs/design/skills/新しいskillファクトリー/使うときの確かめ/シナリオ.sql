-- シナリオの JSON の、形で書けない決まりの合否。check-scenarios-json.js の validate() が読む
-- 入力は 中身 と 事実(assignIdentities の値、テストの決めごと.json の工程の行、出典のファイルが資料の一覧に当たるか)。外れの 1 行は列「場所」の文
CREATE TABLE d AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '中身';
CREATE TABLE 実 AS SELECT 中身 AS j FROM ファイル WHERE 名前 = '事実';
CREATE TABLE 外れ(a INTEGER, i INTEGER, b INTEGER, c INTEGER, 文 TEXT);
INSERT INTO 外れ SELECT 0, 0, 0, 0, '(全体): オブジェクトでない' FROM d WHERE json_type(j) <> 'object';
CREATE TABLE 行 AS SELECT t.表, x.key AS i, x.type = 'object' AS 組, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o
  FROM d, (SELECT '場面' AS 表, '$."シナリオ"' AS p UNION ALL SELECT '決め', '$."テストの決めごと"' UNION ALL SELECT '流れ', '$."数えた流れ"' UNION ALL SELECT '網羅', '$."節"."網羅"'
    UNION ALL SELECT '足りない', '$."節"."足りない箇所"' UNION ALL SELECT '指摘', '$."節"."業務の資料への指摘"' UNION ALL SELECT '仮', '$."節"."仮に決めた点"'
    UNION ALL SELECT '候補', '$."節"."読んだ範囲"."候補"' UNION ALL SELECT '見出し', '$."節"."読んだ範囲"."見出しの分け方"') t,
  json_each(CASE WHEN json_type(d.j, t.p) = 'array' THEN d.j -> t.p ELSE '[]' END) x WHERE json_type(d.j) = 'object';
CREATE INDEX 行の索引 ON 行(表, i);
CREATE TABLE ID AS SELECT DISTINCT o ->> '$.ID' AS id FROM 行 WHERE 表 = '場面' AND json_type(o, '$.ID') = 'text';
CREATE VIEW 工程 AS SELECT CASE WHEN json_type(j, '$."工程"') = 'text' THEN j ->> '$."工程"' ELSE '' END AS s FROM d;
CREATE VIEW 指摘がある AS SELECT 1 AS x FROM d WHERE json_type(j, '$."節"."業務の資料への指摘"') = 'array';
CREATE TABLE 指摘番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '指摘' AND json_type(o, '$."番号"') = 'integer';

-- シナリオ。工程ごとの欄
CREATE VIEW 欄の決まり(工程, 必要, k, 名) AS
  SELECT '結合', 1, key, value FROM json_each('["区分","受け渡すデータ"]') UNION ALL SELECT '総合', 1, key, value FROM json_each('["条件","業務の結果","前のシナリオ","次のシナリオ"]')
  UNION ALL SELECT '結合', 0, key, value FROM json_each('["条件","業務の結果","前のシナリオ","次のシナリオ","条件の文"]') UNION ALL SELECT '総合', 0, key, value FROM json_each('["区分","受け渡すデータ"]');
CREATE VIEW 対象 AS SELECT r.* FROM 行 r, 実 WHERE r.表 = '場面' AND r.組 AND 実.j ->> '$."工程の欄"';
INSERT INTO 外れ SELECT 10, i, 1, 0, 'シナリオ[' || i || '].シナリオ文: シナリオ文が無いか空(全工程で必ず持つ)' FROM 対象 WHERE CASE WHEN json_type(o, '$."シナリオ文"') = 'text' THEN 空か(o ->> '$."シナリオ文"') ELSE 1 END;
INSERT INTO 外れ SELECT 10, i, 2, k, 'シナリオ[' || i || '].' || 名 || ': ' || 工程.s || 'のシナリオに、欄 ' || 名 || ' が無い' FROM 対象, 工程, 欄の決まり q WHERE q.工程 = 工程.s AND q.必要 AND json_type(o, '$."' || 名 || '"') IS NULL;
INSERT INTO 外れ SELECT 10, i, 3, 0, 'シナリオ[' || i || '].出典の区分: 結合のシナリオに、欄 出典の区分 が無い' FROM 対象, 工程 WHERE 工程.s = '結合' AND json_type(o, '$."出典の区分"') IS NULL;
INSERT INTO 外れ SELECT 10, r.i, 3, 0, 'シナリオ[' || r.i || '].出典: 出典の区分が「詳細設計」なのに、出典にトップの欄 詳細設計の資料 のファイルと行の範囲がない'
  FROM 対象 r, 工程, 実 WHERE 工程.s = '結合' AND r.o ->> '$."出典の区分"' = '詳細設計' AND NOT ifnull(実.j ->> ('$."出典"[' || r.i || ']."詳"'), 0);
INSERT INTO 外れ SELECT 10, r.i, 3, 0, 'シナリオ[' || r.i || '].出典: 出典の区分が「業務の資料」なのに、出典に業務の資料のファイルがない'
  FROM 対象 r, 工程, 実 WHERE 工程.s = '結合' AND r.o ->> '$."出典の区分"' = '業務の資料' AND NOT ifnull(実.j ->> ('$."出典"[' || r.i || ']."業"'), 0);
INSERT INTO 外れ SELECT 10, i, 4, k, 'シナリオ[' || i || '].' || 名 || ': ' || 工程.s || 'のシナリオに、' || CASE 工程.s WHEN '結合' THEN '総合' ELSE '結合' END || 'の欄 ' || 名 || ' がある'
  FROM 対象, 工程, 欄の決まり q WHERE q.工程 = 工程.s AND NOT q.必要 AND json_type(o, '$."' || 名 || '"') IS NOT NULL;
INSERT INTO 外れ SELECT 10, i, 5, 0, 'シナリオ[' || i || '].ID: ID が重複している: ' || (o ->> '$.ID') FROM 行 r WHERE 表 = '場面' AND json_type(o, '$.ID') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = '場面' AND x.i < r.i AND json_type(x.o, '$.ID') = 'text' AND x.o ->> '$.ID' = r.o ->> '$.ID');
INSERT INTO 外れ SELECT 20, r.i, 0, 0, 'シナリオ[' || r.i || '].識別: 識別が、名前と業務と種類から作った値 ' || (実.j ->> ('$."場面"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '場面' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."場面"[' || r.i || ']');
INSERT INTO 外れ SELECT 30, i, 0, 0, 'シナリオ: 識別が重複している: ' || (o ->> '$."識別"') FROM 行 r WHERE 表 = '場面' AND json_type(o, '$."識別"') = 'text'
  AND EXISTS (SELECT 1 FROM 行 x WHERE x.表 = '場面' AND x.i < r.i AND json_type(x.o, '$."識別"') = 'text' AND x.o ->> '$."識別"' = r.o ->> '$."識別"');

-- テストの決めごと。工程の決めごとの全件を、1 回ずつ持つ
CREATE TABLE 定 AS SELECT x.key AS k, x.value ->> '$."決めごと"' AS 名, x.value AS v FROM 実, json_each(CASE WHEN json_type(実.j, '$."決めごと"') = 'array' THEN 実.j -> '$."決めごと"' ELSE '[]' END) x;
CREATE VIEW 決めがある AS SELECT 1 AS x FROM d, 実 WHERE json_type(実.j, '$."決めごと"') = 'array' AND json_type(d.j, '$."テストの決めごと"') = 'array';
CREATE VIEW 当たり AS SELECT 定.k, 定.名, 定.v, (SELECT count(*) FROM 行 r WHERE r.表 = '決め' AND json_type(r.o, '$."決めごと"') = 'text' AND r.o ->> '$."決めごと"' = 定.名) AS n,
  (SELECT min(r.i) FROM 行 r WHERE r.表 = '決め' AND json_type(r.o, '$."決めごと"') = 'text' AND r.o ->> '$."決めごと"' = 定.名) AS 初 FROM 定;
INSERT INTO 外れ SELECT 50, k, 0, 0, 'テストの決めごと: 決めごと「' || 名 || '」が ' || n || ' 件ある(1 件にする)' FROM 当たり, 決めがある WHERE n <> 1;
INSERT INTO 外れ SELECT 50, a.k, 0, 0, 'テストの決めごと: 決めごと「' || a.名 || '」の値が選べない: ' || 表示(r.o -> '$."値"')
  FROM 当たり a JOIN 行 r ON r.表 = '決め' AND r.i = a.初, 決めがある WHERE a.n = 1 AND NOT (json_type(r.o, '$."値"') IS 'text' AND r.o ->> '$."値"' IN (SELECT value FROM json_each(a.v, '$."選べる値"')));
INSERT INTO 外れ SELECT 51, r.i, 0, 0, 'テストの決めごと: ' || 工程.s || 'に無い決めごと: ' || 表示(r.o -> '$."決めごと"') FROM 行 r, 工程, 決めがある WHERE r.表 = '決め'
  AND NOT (json_type(r.o, '$."決めごと"') IS 'text' AND r.o ->> '$."決めごと"' IN (SELECT 名 FROM 定));

-- 数えた流れ。数える流れとシナリオは 1 対 1。値の比べは JSON の字で行う(欄がないときは「u」)
CREATE TABLE 流 AS SELECT i, o, json_type(o, '$."数える"') IS 'true' AS 数える, ifnull(o -> '$."シナリオ"', 'u') AS s, CASE WHEN json_type(o, '$."番号"') IN ('object', 'array') THEN NULL ELSE ifnull(o -> '$."番号"', 'u') END AS n FROM 行 WHERE 表 = '流れ';
INSERT INTO 外れ SELECT 60, i, 0, 0, '数えた流れ[' || i || '].番号: 番号が重複している: ' || 表示(o -> '$."番号"') FROM 流 a WHERE EXISTS (SELECT 1 FROM 流 b WHERE b.i < a.i AND b.n = a.n);
INSERT INTO 外れ SELECT 60, i, 1, 0, '数えた流れ[' || i || '].シナリオ: 数えない流れに、シナリオがある' FROM 流 WHERE NOT 数える AND s <> '""';
INSERT INTO 外れ SELECT 60, i, 2, 0, '数えた流れ[' || i || '].理由: 数えない流れに、理由が無い' FROM 流 WHERE NOT 数える AND CASE WHEN json_type(o, '$."理由"') = 'text' THEN 空か(o ->> '$."理由"') ELSE 1 END;
INSERT INTO 外れ SELECT 60, i, 1, 0, '数えた流れ[' || i || '].理由: 数える流れに、理由がある' FROM 流 WHERE 数える AND ifnull(o -> '$."理由"', 'u') <> '""';
CREATE TABLE 組 AS SELECT f.i, f.o, f.s, (SELECT min(r.i) FROM 行 r WHERE r.表 = '場面' AND r.組 AND CASE WHEN json_type(r.o, '$.ID') IN ('object', 'array') THEN 0 ELSE ifnull(r.o -> '$.ID', 'u') = f.s END) AS sc FROM 流 f WHERE f.数える;
INSERT INTO 外れ SELECT 60, i, 3, 0, '数えた流れ[' || i || '].シナリオ: 数える流れに当たるシナリオが無い: ' || CASE s WHEN 'u' THEN 'undefined' ELSE s END FROM 組 WHERE sc IS NULL;
INSERT INTO 外れ SELECT 60, a.i, 3, 0, '数えた流れ[' || a.i || '].シナリオ: 同じシナリオに、流れが 2 つ当たる: ' || 表示(r.o -> '$.ID')
  FROM 組 a JOIN 行 r ON r.表 = '場面' AND r.i = a.sc WHERE EXISTS (SELECT 1 FROM 組 b WHERE b.i < a.i AND b.sc IS NOT NULL AND b.s = a.s);
INSERT INTO 外れ SELECT 60, a.i, 4, 0, '数えた流れ[' || a.i || '].種類: シナリオ ' || 表示(r.o -> '$.ID') || ' の種類と違う'
  FROM 組 a JOIN 行 r ON r.表 = '場面' AND r.i = a.sc WHERE ifnull(r.o -> '$."種類"', 'u') <> ifnull(a.o -> '$."種類"', 'u');
INSERT INTO 外れ SELECT 60, a.i, 5, 0, '数えた流れ[' || a.i || '].区分: シナリオ ' || 表示(r.o -> '$.ID') || ' の区分と違う'
  FROM 組 a JOIN 行 r ON r.表 = '場面' AND r.i = a.sc WHERE CASE WHEN ifnull(r.o -> '$."区分"', 'null') = 'null' THEN '""' ELSE r.o -> '$."区分"' END <> ifnull(a.o -> '$."区分"', 'u');
INSERT INTO 外れ SELECT 61, r.i, 0, 0, 'シナリオ(' || 表示(r.o -> '$.ID') || '): 数えた流れに、このシナリオに当たる流れが無い'
  FROM 行 r, d WHERE r.表 = '場面' AND r.組 AND json_type(d.j, '$."数えた流れ"') = 'array'
    AND NOT CASE WHEN json_type(r.o, '$.ID') IN ('object', 'array') THEN 0 ELSE EXISTS (SELECT 1 FROM 組 g WHERE g.sc IS NOT NULL AND g.s = ifnull(r.o -> '$.ID', 'u')) END;
-- 識別が任意の欄(数えた流れ、網羅、足りない箇所)
INSERT INTO 外れ SELECT 70, t.a, r.i, 0, t.場所 || '[' || r.i || '].識別: 識別が、' || t.元 || 'から作った値 ' || (実.j ->> ('$."' || t.表 || '"[' || r.i || ']')) || ' と違う'
  FROM (SELECT 1 AS a, '流れ' AS 表, '数えた流れ' AS 場所, '流れと出典' AS 元 UNION ALL SELECT 2, '網羅', '節.網羅', '種類と確かめるべきもの' UNION ALL SELECT 3, '足りない', '節.足りない箇所', '種類と名前') t
  JOIN 行 r ON r.表 = t.表, 実 WHERE r.組 AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."' || t.表 || '"[' || r.i || ']');

-- 指摘
INSERT INTO 外れ SELECT 80, i, 0, 0, '節.業務の資料への指摘[' || i || '].番号: 番号が重複している: ' || 字(n) FROM 指摘番号 a WHERE EXISTS (SELECT 1 FROM 指摘番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 90, r.i, 0, 0, '節.業務の資料への指摘[' || r.i || '].識別: 識別が、ファイルと引用と種類から作った値 ' || (実.j ->> ('$."指摘"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '指摘' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."指摘"[' || r.i || ']');
INSERT INTO 外れ SELECT 100, k.key, x.key, 0, '節.今回の状態.' || k.value || '[' || x.key || ']: 節.業務の資料への指摘に無い番号: ' || x.value
  FROM d, 指摘がある, json_each('["増えた指摘","残った指摘","この工程に影響のある指摘"]') k, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."' || k.value || '"') = 'array' THEN d.j -> ('$."節"."今回の状態"."' || k.value || '"') ELSE '[]' END) x
  WHERE x.type = 'text' AND x.value REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value, 4)));
INSERT INTO 外れ SELECT 110, x.key, 0, 0, '節.今回の状態.追加したシナリオ[' || x.key || ']: トップの シナリオ に無い ID: ' || x.value
  FROM d, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."追加したシナリオ"') = 'array' THEN d.j -> '$."節"."今回の状態"."追加したシナリオ"' ELSE '[]' END) x
  WHERE x.type = 'text' AND x.value REGEXP '^SC-\d+$' AND x.value NOT IN (SELECT id FROM ID);
INSERT INTO 外れ SELECT 115, x.key, 0, 0, '節.今回の状態.指摘の状態[' || x.key || '].番号: 節.業務の資料への指摘に無い番号: ' || (x.value ->> '$."番号"')
  FROM d, 指摘がある, json_each(CASE WHEN json_type(d.j, '$."節"."今回の状態"."指摘の状態"') = 'array' THEN d.j -> '$."節"."今回の状態"."指摘の状態"' ELSE '[]' END) x
  WHERE CASE WHEN x.type = 'object' THEN json_type(x.value, '$."番号"') = 'text' AND (x.value ->> '$."状態"') IS NOT 'なくなった' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(x.value ->> '$."番号"', 4))) ELSE 0 END;

-- 網羅
INSERT INTO 外れ SELECT 120, r.i, 0, x.key, '節.網羅[' || r.i || '].シナリオ[' || x.key || ']: トップの シナリオ に無い ID: ' || x.value
  FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."シナリオ"') = 'array' THEN r.o -> '$."シナリオ"' ELSE '[]' END) x WHERE r.表 = '網羅' AND r.組 AND x.type = 'text' AND x.value REGEXP '^SC-\d+$' AND x.value NOT IN (SELECT id FROM ID);
CREATE TABLE 網 AS SELECT i, o ->> '$."網羅"' AS m, CASE WHEN json_type(o, '$."シナリオ"') = 'array' THEN json_array_length(o, '$."シナリオ"') > 0 ELSE 0 END AS 有,
  CASE WHEN json_type(o, '$."確かめていない理由"') = 'text' THEN 空か(o ->> '$."確かめていない理由"') ELSE 1 END AS 理空 FROM 行 WHERE 表 = '網羅' AND 組;
INSERT INTO 外れ SELECT 120, i, 1, 0, '節.網羅[' || i || ']: 網羅が ○ なのに、シナリオが空' FROM 網 WHERE m = '○' AND NOT 有;
INSERT INTO 外れ SELECT 120, i, 2, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が ○ のとき、空でない値は外れ' FROM 網 WHERE m = '○' AND NOT 理空;
INSERT INTO 外れ SELECT 120, i, 1, 0, '節.網羅[' || i || ']: 網羅が × なのに、シナリオが空でない' FROM 網 WHERE m = '×' AND 有;
INSERT INTO 外れ SELECT 120, i, 2, 0, '節.網羅[' || i || '].確かめていない理由: 網羅が × のとき、空の値は外れ' FROM 網 WHERE m = '×' AND 理空;

-- 指摘を 1 つ指す欄
CREATE VIEW 指摘欄(a, i, p, t, v, 字, 必須) AS
  SELECT 130, i, '節.仮に決めた点[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '仮' AND 組
  UNION ALL SELECT 150, i, '節.足りない箇所[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 1 FROM 行 WHERE 表 = '足りない'
  UNION ALL SELECT 180, i, '節.読んだ範囲.見出しの分け方[' || i || '].指摘', json_type(o, '$."指摘"'), o ->> '$."指摘"', o -> '$."指摘"', 0 FROM 行 WHERE 表 = '見出し';
INSERT INTO 外れ SELECT a, i, 1, 0, p || ': ' || CASE WHEN 必須 THEN '' ELSE '空の文字列か ' END || '指摘-<番号> の形でない: ' || 字 FROM 指摘欄
  WHERE t IS NOT NULL AND NOT (t = 'text' AND v = '' AND NOT 必須) AND NOT (t = 'text' AND v REGEXP '^指摘-\d+$');
INSERT INTO 外れ SELECT a, i, 1, 0, p || ': 節.業務の資料への指摘に無い番号: ' || v FROM 指摘欄, 指摘がある
  WHERE t = 'text' AND v REGEXP '^指摘-\d+$' AND NOT EXISTS (SELECT 1 FROM 指摘番号 WHERE n = 数(substr(v, 4)));

-- 仮に決めた点
CREATE TABLE 仮番号 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '仮' AND json_type(o, '$."番号"') = 'integer';
INSERT INTO 外れ SELECT 130, i, 0, 0, '節.仮に決めた点[' || i || '].番号: 番号が重複している: 仮-' || 字(n) FROM 仮番号 a WHERE EXISTS (SELECT 1 FROM 仮番号 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 140, r.i, 0, 0, '節.仮に決めた点[' || r.i || '].識別: 識別が、テストベースのどこが読めなかったかから作った値 ' || (実.j ->> ('$."仮"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '仮' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."仮"[' || r.i || ']');
CREATE TABLE 仮参照 AS SELECT n.value AS n, r.i AS i, n.key AS k FROM 行 r, json_each(CASE WHEN json_type(r.o, '$."仮の番号"') = 'array' THEN r.o -> '$."仮の番号"' ELSE '[]' END) n WHERE r.表 = '場面' AND r.組 AND n.type = 'integer';
INSERT INTO 外れ SELECT 145, i, k, 0, 'シナリオ.仮の番号: 節.仮に決めた点に無い番号: 仮-' || 字(n) FROM 仮参照 a WHERE n NOT IN (SELECT n FROM 仮番号)
  AND NOT EXISTS (SELECT 1 FROM 仮参照 b WHERE b.n = a.n AND (b.i, b.k) < (a.i, a.k));

-- 読んだ範囲の候補
CREATE TABLE 候番 AS SELECT o ->> '$."番号"' AS n, i FROM 行 WHERE 表 = '候補' AND json_type(o, '$."番号"') = 'integer';
INSERT INTO 外れ SELECT 160, i, 0, 0, '節.読んだ範囲.候補[' || i || '].番号: 番号が重複している: 候補-' || 字(n) FROM 候番 a WHERE EXISTS (SELECT 1 FROM 候番 b WHERE b.n = a.n AND b.i < a.i);
INSERT INTO 外れ SELECT 170, r.i, 0, 0, '節.読んだ範囲.候補[' || r.i || '].識別: 識別が、名前と出典から作った値 ' || (実.j ->> ('$."候補"[' || r.i || ']')) || ' と違う'
  FROM 行 r, 実 WHERE r.表 = '候補' AND json_type(r.o, '$."識別"') = 'text' AND r.o ->> '$."識別"' IS NOT 実.j ->> ('$."候補"[' || r.i || ']');

CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 文, '', '', 1 FROM 外れ ORDER BY a, i, b, c;
-- 渡し忘れた入力を「問題なし」と読み違えないために、要る名前を宣言する
CREATE TABLE 要る入力(名前 TEXT);
INSERT INTO 要る入力 VALUES ('中身'), ('事実');
