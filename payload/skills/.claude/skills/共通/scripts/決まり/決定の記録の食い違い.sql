-- 先に: 記録に番号を付ける.sql
-- 目的: DESIGN.mdの決定の記録.json の全文の、項目どうしの食い違いを決める。形(欄の抜け、型、選択肢、番号の書式)は、形のファイルが確かめる
-- 使い方: 値 記録の字(記録の全文)か 記録(記録の道)を渡し、出す物「食い違い」(文の配列。0 件なら、DESIGN.md を AI の判断なしに作れる)を読む。決まり/check-decision-record.sql は、この決まりを先に流す
DROP VIEW 出す物;
CREATE TABLE 出典 AS SELECT key AS i, value ->> '文書の id' AS id, value ->> '場所' AS 場所, value ->> '状態' AS 状態 FROM 記, json_each(j, '$.出典');
CREATE TABLE 規則 AS SELECT key AS i, value ->> '頭の語' AS 頭, value ->> '番号' AS 番, (value ->> '頭の語') || '-' || printf('%02d', value ->> '番号') AS id, value ->> '見出し' AS 見出し, value ->> '番号の由来' AS 由来, value -> '出典' AS 元, value -> '採らなかった決まり' AS 外した FROM 記, json_each(j, '$.規則');
-- 文を持つ所。並びは、規則ごとに出典、採らなかった決まり、最後に入れなかった決まり
CREATE TABLE 文 AS
  SELECT i AS a, -1 AS b, 元 AS o, '規則 ' || id || ' の出典' AS 所, NOT 由来 REGEXP '^(?:部品の決定|画面の見た目の決定)' AS 比べる FROM 規則
  UNION ALL SELECT i, key, value, '規則 ' || 規則.id || ' の採らなかった決まり', NOT 由来 REGEXP '^(?:部品の決定|画面の見た目の決定)' FROM 規則, json_each(外した)
  UNION ALL SELECT 1e9, key, value, '入れなかった決まり', 1 FROM 記, json_each(j, '$.入れなかった決まり');
-- 場所の名前: 文書の id、ファイル、行、文そのもの。文は、先頭の箇条書きの印とすべての空白を除く。同じ行の別の文は、別の場所になる
CREATE TABLE 場所 AS SELECT a, b, 所, 比べる, o ->> '文書の id' AS 文書, ifnull(o ->> 'ファイル', '') AS f, o ->> '行' AS 行, o ->> '文' AS 文,
    (o ->> '文書の id') || ' ' || ifnull(o ->> 'ファイル', '') || ' ' || (o ->> '行') || ' ' || (SELECT group_concat(value, '') FROM json_each(分ける((SELECT group_concat(value, '') FROM json_each(分ける(o ->> '文', '^\s*(?:[-*+]|\d+\.)\s+'))), '\s+'))) AS 鍵 FROM 文;
CREATE TABLE 作り AS SELECT d.key AS i, b.key AS k, d.value ->> '決定の番号' AS 決定, b.value ->> '作りの名前' AS 名, b.value ->> '区分' <> '使わない' AND NOT ifnull(b.value ->> '別のまとまりに移った', 0) AS 使う,
    lower(b.value ->> 'タグ') || CASE WHEN ifnull(b.value ->> '種類の属性', '') = '' THEN '' ELSE '[type=' || (b.value ->> '種類の属性') || ']' END || ifnull((SELECT group_concat('.' || value, '' ORDER BY key) FROM json_each(b.value, '$.クラス')), '') AS 正
  FROM 記, json_each(j, '$.部品') d, json_each(d.value, '$.作り') b;
CREATE TABLE 見た目 AS SELECT key AS i, value ->> '決定の番号' AS 決定, value ->> '使いみち' AS 使いみち FROM 記, json_each(j, '$.画面に出た部品の見た目');
CREATE VIEW 規則の数 AS SELECT 由来, count(*) AS n FROM 規則 WHERE 頭 = 'Components' GROUP BY 由来;
CREATE VIEW 食い違い(段, a, b, c, l) AS
  SELECT 0, 0, 0, 0, 'JSON として読めない' FROM 記 WHERE j IS NULL
  UNION ALL SELECT 1, 0, 0, 0, '項目の並びが決めた順(値、部品、プロジェクト、出典、既にある DESIGN.md、ルールの文書のトークン、規則、消す規則、入れなかった決まり、雛形、規則の番号の最大。画面で測った見た目を使うときだけ、最後に 画面に出た部品の見た目)と違う'
    FROM (SELECT ifnull((SELECT group_concat(key, '|' ORDER BY id) FROM json_each(j)), '') AS 順 FROM 記 WHERE j <> 'null')
    WHERE NOT EXISTS (SELECT 1 FROM 値 WHERE 名前 = '並びは見ない') AND 順 NOT IN ('値|部品|プロジェクト|出典|既にある DESIGN.md|ルールの文書のトークン|規則|消す規則|入れなかった決まり|雛形|規則の番号の最大', '値|部品|プロジェクト|出典|既にある DESIGN.md|ルールの文書のトークン|規則|消す規則|入れなかった決まり|雛形|規則の番号の最大|画面に出た部品の見た目')
  -- 識別を持たない前の版の項目は、番号を確かめない
  UNION ALL SELECT 2, n, i, k, l FROM 番号の外れ
  UNION ALL SELECT 3, 0, 0, 0, '状態が「決定の記録」の出典が、ちょうど 1 件でない' WHERE (SELECT count(*) FROM 出典 WHERE 状態 = '決定の記録') <> 1
  UNION ALL SELECT 4, 0, 0, 0, '出典の番号が重なっている' WHERE (SELECT count(*) <> count(DISTINCT id) FROM 出典)
  UNION ALL SELECT iif(EXISTS (SELECT 1 FROM 値 WHERE 名前 = '見出しも示す'), 1, 5), i, 0, 0, '規則 ' || id || ' の見出し' || iif(EXISTS (SELECT 1 FROM 値 WHERE 名前 = '見出しも示す'), '「' || ifnull(見出し, 'undefined') || '」', '') || 'が、頭の語と番号から作る見出しと違う' FROM 規則 WHERE 見出し IS NOT id
  UNION ALL SELECT 5, i, 1, 0, '規則の見出し ' || id || ' が重なっている' FROM 規則 r WHERE EXISTS (SELECT 1 FROM 規則 q WHERE q.id = r.id AND q.i < r.i)
  UNION ALL SELECT 5, a, 2, b, replace(所, ' の出典', '') || CASE b WHEN -1 THEN '' ELSE 'の出典' END || CASE b WHEN -1 THEN ' の出典 ' ELSE ' ' END || 文書 || ' が、項目「出典」にない' FROM 場所 WHERE a < 1e9 AND 文書 NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 5, i, 3, 0, '規則 ' || id || ' の番号が、項目「規則の番号の最大」の ' || 頭 || ' の最大 ' || 大 || ' より大きい' FROM (SELECT 規則.*, ifnull(j -> '規則の番号の最大' ->> 頭, 0) AS 大 FROM 規則, 記) WHERE 大 < 番
  -- 番号を引き継ぐ 3 つの出どころの規則は、既にある最大の番号以下でも誤りにしない
  UNION ALL SELECT 5, i, 4, 0, '規則 ' || id || ' の番号が、既にある DESIGN.md の最大 ' || 大 || ' 以下なのに、由来が「既にある規則」でない' FROM (SELECT 規則.*, j -> '既にある DESIGN.md' -> '規則の最大の番号' ->> 頭 AS 大 FROM 規則, 記) WHERE 大 >= 番 AND NOT 由来 REGEXP '^(?:既にある規則|部品の決定|画面の見た目の決定)'
  UNION ALL SELECT 6, key, 0, 0, 'ルールの文書のトークン ' || (value ->> 'トークンの名前') || ' の出典 ' || (value -> '出典' ->> '文書の id') || ' が、項目「出典」にない' FROM 記, json_each(j, '$.ルールの文書のトークン') WHERE value -> '出典' ->> '文書の id' NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 7, key, 0, 0, 'Overview の文の出典 ' || (value ->> '文書の id') || ' が、項目「出典」にない' FROM 記, json_each(j, '$.プロジェクト."Overview の文"') WHERE value ->> '文書の id' NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 8, b, 0, 0, '入れなかった決まりの出典 ' || 文書 || ' が、項目「出典」にない' FROM 場所 WHERE a = 1e9 AND 文書 NOT IN (SELECT id FROM 出典)
  UNION ALL SELECT 9, 0, 0, 0, '雛形の出典 ' || (j -> '雛形' ->> '文書の id') || ' が、項目「出典」にない' FROM 記 WHERE j -> '雛形' ->> '文書の id' IS NOT NULL AND j -> '雛形' ->> '文書の id' NOT IN (SELECT id FROM 出典)
  -- 値、部品、画面に出た見た目の決定の番号は、重ならない
  UNION ALL SELECT 10, 並, 0, 0, '決定の番号 ' || id || ' が重なっている' FROM (SELECT id, 並, row_number() OVER (PARTITION BY id ORDER BY 並) AS 何 FROM (
      SELECT v.value ->> '決定の番号' AS id, k.key * 1000000 + v.key AS 並 FROM 記, json_each('["値","部品","画面に出た部品の見た目"]') k, json_each(j, '$.' || k.value) v)) WHERE 何 = 2
  UNION ALL SELECT 11, i, k, 0, '部品の決定 ' || 決定 || ' の作りの名前「' || 名 || '」が、タグと種類の属性とクラスから作る名前「' || 正 || '」と違う' FROM 作り WHERE 名 IS NOT 正
  -- 使う作りがある部品の決定と、画面に出た見た目の決定は、対応する規則を 1 件ずつ持つ
  UNION ALL SELECT 12, i, 0, 0, '部品の決定 ' || 決定 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (SELECT i, 決定, ifnull((SELECT n FROM 規則の数 WHERE 由来 = '部品の決定 ' || 決定), 0) AS n FROM 作り WHERE 使う GROUP BY i) WHERE n <> 1
  UNION ALL SELECT 13, i, 0, 0, '画面に出た見た目の決定の使いみち「' || 使いみち || '」が重なっている' FROM (SELECT *, row_number() OVER (PARTITION BY 使いみち ORDER BY i) AS 何 FROM 見た目) WHERE 何 = 2
  UNION ALL SELECT 14, i, 0, 0, '画面に出た見た目の決定 ' || 決定 || ' に対応する規則が、' || n || ' 件ある(1 件にする)' FROM (SELECT i, 決定, ifnull((SELECT n FROM 規則の数 WHERE 由来 = '画面の見た目の決定 ' || 決定), 0) AS n FROM 見た目) WHERE n <> 1
  -- ルールの文書の文は、規則の出典か、採らなかった決まりか、入れなかった決まりの、どれか 1 か所にだけある
  UNION ALL SELECT 15, a, b, 0, '文「' || substr(文, 1, 40) || '」(' || iif(f = '', 文書, f) || ':' || 行 || ')が、' || 先 || 'と' || 所 || 'の 2 か所にある(1 か所にする)' FROM (SELECT *, row_number() OVER w AS 何, first_value(所) OVER w AS 先 FROM 場所 WHERE 比べる AND 行 IS NOT NULL WINDOW w AS (PARTITION BY 鍵 ORDER BY a, b)) WHERE 何 > 1;
CREATE VIEW 出す物(名前, 中身) AS SELECT '食い違い', (SELECT json_group_array(l ORDER BY 段, a, b, c) FROM 食い違い);
