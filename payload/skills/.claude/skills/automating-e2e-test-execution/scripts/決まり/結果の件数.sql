-- 結果入りのテストケースの JSON の欄「結果」の値ごとの行の数と、終わりの条件の結果の行「- 結果の件数: …」を出す(step 7-5)。入力は 元:=<結果入りのテストケースの JSON のパス>
-- 終了コード: 0 は数えられた、1 は結果が「実行前」のままの行か、3 つの値のどれでもない値の行がある、2 は呼び出しの誤りか、ファイルを読めないか、欄がない
CREATE TABLE 要る入力(名前 TEXT);
CREATE TABLE a AS SELECT coalesce((SELECT 値 FROM 値 WHERE 名前 = '元'), '') AS f, (SELECT count(*) FROM 値 WHERE 名前 = '余り') AS 余;
CREATE TABLE d AS SELECT f, 余, CASE WHEN f <> '' THEN '結果入りのテストケースの JSON `' || 解く(f) || '` ' ELSE '結果入りのテストケースの JSON' END AS 名, 読み解く(全文(f)) AS j FROM a;
CREATE TABLE 行 AS SELECT x.key AS i, CASE WHEN x.type = 'object' THEN x.value ELSE '{}' END AS o FROM d, json_each(CASE WHEN json_type(d.j, '$."テストケース"') = 'array' THEN d.j -> '$."テストケース"' ELSE '[]' END) x;
CREATE TABLE 値行 AS SELECT i, CASE WHEN json_type(o, '$."結果"."結果"') = 'text' THEN o ->> '$."結果"."結果"' END AS v, coalesce(o ->> '$.ID', '(ID なし)') AS id, coalesce(o -> '$."結果"."結果"', 'undefined') AS 字 FROM 行;
CREATE VIEW 数 AS SELECT (SELECT count(*) FROM 値行 WHERE v = '合格') AS 合, (SELECT count(*) FROM 値行 WHERE v = '不合格') AS 否, (SELECT count(*) FROM 値行 WHERE v = '保留') AS 保;
CREATE VIEW 外 AS SELECT group_concat(id || '(' || 字 || ')', '、' ORDER BY i) AS t FROM 値行 WHERE v IS NULL OR v NOT IN ('合格', '不合格', '保留');
CREATE VIEW 止(順, 理) AS
  SELECT 1, '呼び出しの誤り: 引数が <結果入りのテストケースの JSON のパス> の 1 つでない' FROM d WHERE f = '' OR 余 > 0
  UNION ALL SELECT 2, f || ' を JSON として読めない' FROM d WHERE j IS NULL
  UNION ALL SELECT 3, f || ' に、欄「テストケース」の配列がない' FROM d WHERE json_type(j, '$."テストケース"') IS NOT 'array';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS
  SELECT '元', 名 || 'の欄「結果」の値ごとの行の数を数えられない(' || 理 || ')。', 名 || 'の欄「結果」の値を確かめてから、もう一度依頼する。', 2 FROM 止, d ORDER BY 順;
CREATE VIEW 出す物(名前, 中身) AS
  SELECT '表示', json_array('合格: ' || 合 || ' 件', '不合格: ' || 否 || ' 件', '保留: ' || 保 || ' 件', '- 結果の件数: 合格 ' || 合 || ' 件、不合格(アプリの不具合の候補) ' || 否 || ' 件、保留 ' || 保 || ' 件') FROM 数
  UNION ALL SELECT '終了', CASE WHEN t IS NULL THEN '0' ELSE '1' END FROM 外
  UNION ALL SELECT '後で中止', CASE WHEN t IS NULL THEN 'null' ELSE json_object('理由', 名 || 'の欄「結果」の値ごとの行の数を数えられない(欄「結果」が 合格、不合格、保留 のどれでもない行: ' || t || ')。', '次', 名 || 'の欄「結果」の値を確かめてから、もう一度依頼する。', '終了', 1) END FROM 外, d;
